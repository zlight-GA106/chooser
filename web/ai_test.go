package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Grading now runs directly in the browser. A server should never accept these credentials.
func TestNoAIRelay(t *testing.T) {
	handler := handlerForTest(t, "/practice/")
	for _, path := range []string{"api/grade", "api/ai/test", "chat/completions"} {
		r := httptest.NewRequest(http.MethodPost, "/practice/"+path, strings.NewReader("{}"))
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != http.StatusNotFound && w.Code != http.StatusMethodNotAllowed {
			t.Errorf("unexpected response to %s: %d", path, w.Code)
		}
	}
}
