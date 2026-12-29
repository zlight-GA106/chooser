// EasyChooser's small HTTP server uses only the Go standard library. All quiz
// state stays in the browser; the optional AI endpoints only forward the
// minimum fill-blank grading payload using a user-supplied, non-persistent key.
package main

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"crypto/tls"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"
)

const version = "1.5.1"

//go:embed dist/*
var embeddedFiles embed.FS

type asset struct {
	body, compressed []byte
	etag, gzipETag   string
	contentType      string
}

type webHandler struct {
	base   string
	assets map[string]asset
	ai     *aiService
}

func main() {
	addr := flag.String("addr", "0.0.0.0:8088", "HTTP listen address")
	base := flag.String("base-path", "/", "URL prefix, for example /chooser/")
	cert := flag.String("cert", "", "HTTPS certificate PEM file; requires -key")
	key := flag.String("key", "", "HTTPS private key PEM file; requires -cert")
	icp := flag.String("icp", os.Getenv("CHOOSER_ICP"), "website ICP filing number shown in the footer; empty hides it")
	showVersion := flag.Bool("version", false, "print version and exit")
	flag.Parse()
	if *showVersion {
		fmt.Printf("EasyChooser server %s (%s, %s/%s)\n", version, runtime.Version(), runtime.GOOS, runtime.GOARCH)
		return
	}
	if (*cert == "") != (*key == "") {
		log.Fatal("HTTPS requires both -cert and -key")
	}
	files, err := fs.Sub(embeddedFiles, "dist")
	if err != nil {
		log.Fatal(err)
	}
	handler, err := newWebHandler(files, *base, *icp)
	if err != nil {
		log.Fatal(err)
	}
	listener, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatal(err)
	}
	server := newHTTPServer(handler)
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	defer signal.Stop(stop)
	go func() {
		<-stop
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = server.Shutdown(ctx)
	}()
	protocol := "http"
	if *cert != "" {
		protocol = "https"
	}
	fmt.Printf("EasyChooser server v%s\nListen: %s://%s%s\n", version, protocol, listener.Addr(), handler.base)
	fmt.Println("Quiz banks, progress and answers are saved in each browser; AI grading is optional and uses only a user-supplied, non-persistent DeepSeek API Key.")
	if *cert != "" {
		err = server.ServeTLS(listener, *cert, *key)
	} else {
		err = server.Serve(listener)
	}
	if err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

func newHTTPServer(handler http.Handler) *http.Server {
	return &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      45 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    16 << 10,
		TLSConfig:         &tls.Config{MinVersion: tls.VersionTLS12},
	}
}

func normalizeBase(value string) (string, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return "/", nil
	}
	if !strings.HasPrefix(value, "/") || strings.ContainsAny(value, "\\?#\x00") {
		return "", errors.New("base-path must be an absolute URL path, for example /chooser/")
	}
	for _, component := range strings.Split(value, "/") {
		if component == "." || component == ".." {
			return "", errors.New("base-path must not contain dot path components")
		}
	}
	if strings.Contains(value, "//") {
		return "", errors.New("base-path must not contain repeated slashes")
	}
	return strings.TrimSuffix(value, "/") + "/", nil
}

func newWebHandler(files fs.FS, base string, icpValues ...string) (*webHandler, error) {
	prefix, err := normalizeBase(base)
	if err != nil {
		return nil, err
	}
	handler := &webHandler{base: prefix, assets: make(map[string]asset), ai: newAIService()}
	err = fs.WalkDir(files, ".", func(name string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if name != "." && (strings.HasPrefix(entry.Name(), ".") || strings.HasPrefix(entry.Name(), "_")) {
			if entry.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if entry.IsDir() || !publicExtension(path.Ext(name)) {
			return nil
		}
		body, readErr := fs.ReadFile(files, name)
		if readErr != nil {
			return readErr
		}
		item := asset{body: body, etag: entityTag(body), contentType: contentType(name)}
		if compressible(name) && len(body) >= 256 {
			var buffer bytes.Buffer
			writer, writeErr := gzip.NewWriterLevel(&buffer, gzip.BestCompression)
			if writeErr != nil {
				return writeErr
			}
			if _, writeErr = writer.Write(body); writeErr != nil {
				return writeErr
			}
			if writeErr = writer.Close(); writeErr != nil {
				return writeErr
			}
			if buffer.Len()+32 < len(body) {
				item.compressed = buffer.Bytes()
				item.gzipETag = entityTag(item.compressed)
			}
		}
		handler.assets[name] = item
		return nil
	})
	if err != nil {
		return nil, err
	}
	if _, exists := handler.assets["index.html"]; !exists {
		return nil, errors.New("embedded application is missing dist/index.html")
	}
	if len(icpValues) > 0 && strings.TrimSpace(icpValues[0]) != "" {
		// The deployer supplies the real filing number. Never invent one; when
		// empty the footer stays hidden in site.js.
		encoded, encodeErr := json.Marshal(strings.TrimSpace(icpValues[0]))
		if encodeErr != nil {
			return nil, errors.New("invalid ICP filing number")
		}
		body := []byte("window.CHOOSER_SITE_ICP = " + string(encoded) + ";\n")
		handler.assets["site-config.js"] = asset{body: body, etag: entityTag(body), contentType: contentType("site-config.js")}
	}
	return handler, nil
}

func (h *webHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Referrer-Policy", "same-origin")
	requestPath := r.URL.Path
	if strings.ContainsAny(requestPath, "\\\x00") || strings.Contains(requestPath, "//") {
		http.NotFound(w, r)
		return
	}
	for _, component := range strings.Split(requestPath, "/") {
		if component == "." || component == ".." || strings.HasPrefix(component, ".") {
			http.NotFound(w, r)
			return
		}
	}
	if h.base != "/" && requestPath == strings.TrimSuffix(h.base, "/") {
		target := h.base
		if r.URL.RawQuery != "" {
			target += "?" + r.URL.RawQuery
		}
		http.Redirect(w, r, target, http.StatusPermanentRedirect)
		return
	}
	if !strings.HasPrefix(requestPath, h.base) {
		http.NotFound(w, r)
		return
	}
	name := strings.TrimPrefix(requestPath, h.base)
	if name == "api/grade" || name == "api/ai/test" {
		if r.Method != http.MethodPost {
			w.Header().Set("Allow", http.MethodPost)
			writeAPIError(w, apiFailure{Status: http.StatusMethodNotAllowed, Code: "method_not_allowed", Message: "AI 接口仅接受 POST 请求。"})
			return
		}
		if !sameOriginRequest(r) {
			writeAPIError(w, apiFailure{Status: http.StatusForbidden, Code: "cross_origin_denied", Message: "AI 接口仅允许同源页面调用。"})
			return
		}
		mediaType, _, mediaErr := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if mediaErr != nil || !strings.EqualFold(mediaType, "application/json") {
			writeAPIError(w, apiFailure{Status: http.StatusUnsupportedMediaType, Code: "unsupported_media_type", Message: "AI 接口只接受 application/json 请求。"})
			return
		}
		if h.ai == nil {
			writeAPIError(w, apiFailure{Status: http.StatusServiceUnavailable, Code: "ai_unavailable", Message: "AI 阅卷服务未就绪。"})
			return
		}
		if name == "api/grade" {
			h.ai.handleGrade(w, r)
		} else {
			h.ai.handleTest(w, r)
		}
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		w.Header().Set("Cache-Control", "no-store")
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if name == "healthz" {
		writeJSON(w, r, map[string]string{"status": "ok", "version": version})
		return
	}
	if name == "api/version" {
		writeJSON(w, r, map[string]string{"name": "EasyChooser", "version": version, "backend": "go", "storage": "browser-local"})
		return
	}
	if name == "" {
		name = "index.html"
	}
	item, exists := h.assets[name]
	if !exists {
		http.NotFound(w, r)
		return
	}
	body, tag := item.body, item.etag
	w.Header().Set("Vary", "Accept-Encoding")
	if len(item.compressed) > 0 && acceptsGzip(r.Header.Get("Accept-Encoding")) {
		body, tag = item.compressed, item.gzipETag
		w.Header().Set("Content-Encoding", "gzip")
	} else if rejectsIdentity(r.Header.Get("Accept-Encoding")) {
		http.Error(w, "No acceptable content encoding", http.StatusNotAcceptable)
		return
	}
	w.Header().Set("Content-Type", item.contentType)
	w.Header().Set("ETag", tag)
	switch name {
	case "index.html", "help.html", "sw.js", "site-config.js":
		w.Header().Set("Cache-Control", "no-cache")
	default:
		if r.URL.Query().Get("v") != "" {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "public, max-age=86400")
		}
	}
	if name == "sw.js" {
		w.Header().Set("Service-Worker-Allowed", h.base)
	}
	if matchesEntityTag(r.Header.Get("If-None-Match"), tag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	if r.Method == http.MethodHead {
		w.WriteHeader(http.StatusOK)
		return
	}
	_, _ = w.Write(body)
}

// sameOriginRequest rejects browser cross-site calls while still allowing
// non-browser clients such as curl (which omit Origin). Requiring JSON and not
// emitting CORS headers provides the second layer.
func sameOriginRequest(r *http.Request) bool {
	if site := r.Header.Get("Sec-Fetch-Site"); site != "" && site != "same-origin" && site != "none" {
		return false
	}
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Host == "" || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return false
	}
	return strings.EqualFold(parsed.Host, r.Host)
}

func writeJSON(w http.ResponseWriter, r *http.Request, value any) {
	body, _ := json.Marshal(value)
	body = append(body, '\n')
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	if r.Method != http.MethodHead {
		_, _ = w.Write(body)
	}
}

func entityTag(body []byte) string {
	digest := sha256.Sum256(body)
	return `"` + hex.EncodeToString(digest[:]) + `"`
}

func matchesEntityTag(header, current string) bool {
	for _, part := range strings.Split(header, ",") {
		part = strings.TrimSpace(part)
		if part == "*" || strings.TrimPrefix(part, "W/") == current {
			return true
		}
	}
	return false
}

func encodingQuality(header, name string) (float64, bool) {
	for _, part := range strings.Split(header, ",") {
		fields := strings.Split(part, ";")
		if !strings.EqualFold(strings.TrimSpace(fields[0]), name) {
			continue
		}
		quality := 1.0
		for _, parameter := range fields[1:] {
			pair := strings.SplitN(strings.TrimSpace(parameter), "=", 2)
			if len(pair) == 2 && strings.EqualFold(pair[0], "q") {
				value, err := strconv.ParseFloat(strings.TrimSpace(pair[1]), 64)
				if err != nil || value < 0 || value > 1 {
					value = 0
				}
				quality = value
			}
		}
		return quality, true
	}
	return 0, false
}

func acceptsGzip(header string) bool {
	if quality, exists := encodingQuality(header, "gzip"); exists {
		return quality > 0
	}
	quality, exists := encodingQuality(header, "*")
	return exists && quality > 0
}

func rejectsIdentity(header string) bool {
	if quality, exists := encodingQuality(header, "identity"); exists {
		return quality == 0
	}
	quality, exists := encodingQuality(header, "*")
	return exists && quality == 0
}

func publicExtension(extension string) bool {
	switch strings.ToLower(extension) {
	case ".html", ".css", ".js", ".xml", ".csv", ".json", ".webmanifest", ".ico", ".png", ".svg", ".jpg", ".jpeg", ".webp", ".woff2", ".txt":
		return true
	}
	return false
}

func compressible(name string) bool {
	switch strings.ToLower(path.Ext(name)) {
	case ".html", ".css", ".js", ".xml", ".csv", ".json", ".webmanifest", ".svg", ".txt":
		return true
	}
	return false
}

func contentType(name string) string {
	switch strings.ToLower(path.Ext(name)) {
	case ".html":
		return "text/html; charset=utf-8"
	case ".css":
		return "text/css; charset=utf-8"
	case ".js":
		return "text/javascript; charset=utf-8"
	case ".xml":
		return "application/xml; charset=utf-8"
	case ".csv":
		return "text/csv; charset=utf-8"
	case ".json":
		return "application/json; charset=utf-8"
	case ".webmanifest":
		return "application/manifest+json; charset=utf-8"
	}
	if value := mime.TypeByExtension(path.Ext(name)); value != "" {
		return value
	}
	return "application/octet-stream"
}
