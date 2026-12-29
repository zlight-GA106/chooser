/* Render the optional deployer-supplied ICP filing number; never invent one. */
(function () {
  'use strict';
  var footer = document.getElementById('site-footer'), link = document.getElementById('site-icp');
  if (!footer || !link) return;
  var value = typeof window.CHOOSER_SITE_ICP === 'string' ? window.CHOOSER_SITE_ICP.replace(/^\s+|\s+$/g, '') : '';
  if (!value) { footer.hidden = true; return; }
  link.textContent = value;
  link.href = 'https://beian.miit.gov.cn/';
  link.hidden = false;
  footer.hidden = false;
}());
