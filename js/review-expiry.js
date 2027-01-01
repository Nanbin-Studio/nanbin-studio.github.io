/* ============================================================
   2026 year-in-review availability window
   The BITE! film and its modal entry are retired after
   2027-02-16 23:59:59 UTC+8 (15:59:59 UTC).
   Shared by index.html and review/film/index.html so the cutoff
   lives in one place.
   ============================================================ */
(function (w) {
  var EXPIRES_AT = 1802793599000; // 2027-02-16T23:59:59+08:00
  w.NCM_REVIEW_EXPIRES_AT = EXPIRES_AT;
  w.NCM_REVIEW_EXPIRED = function () { return Date.now() > EXPIRES_AT; };
})(window);
