/*
 * Thin UI for the gic.mx web teaser. All rule logic lives in the stateless
 * Cloudflare Worker; this file only selects a file and renders its response.
 */
(function () {
  "use strict";

  var MAX_BYTES = 15 * 1024 * 1024;

  function byId(id) { return document.getElementById(id); }

  // Anonymous daily totals on f.gic.mx: only an event name leaves the page,
  // never the file, its name or anything found in it.
  function countEvent(event) {
    try {
      var query = new URLSearchParams(window.location.search);
      if (query.get("qa") === "1" || query.get("src") === "qa") return;
      try { if (window.localStorage.getItem("gic-analytics-qa") === "1") return; } catch (_) {}
      var url = "https://f.gic.mx/e";
      var body = JSON.stringify({ site: "checker", event: event });
      try {
        if (navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: "text/plain;charset=UTF-8" }))) return;
      } catch (_) {}
      fetch(url, { method: "POST", body: body, keepalive: true, credentials: "omit", referrerPolicy: "no-referrer" })
        .catch(function () {});
    } catch (_) {
      // Counting must never break the check.
    }
  }

  // A file that was not scanned, or a partial check with nothing found, is
  // neither clean nor a finding.
  function countResult(data) {
    if (data.tooLargeForScan) return;
    if (data.severity === "not_built" || Number(data.issueCount) > 0) countEvent("result_findings");
    else if (data.coverage !== "partial") countEvent("result_clean");
  }

  document.addEventListener("DOMContentLoaded", function () {
    var root = byId("teaser");
    if (!root) return;
    countEvent("page_open");
    document.addEventListener("click", function (event) {
      var link = event.target && event.target.closest &&
        event.target.closest('a[data-store-platform], a[href*="apps.apple.com"], a[href*="play.google.com"]');
      if (link) countEvent("store_click");
    });
    var endpoint = root.getAttribute("data-endpoint") || "";
    var drop = byId("teaser-drop");
    var input = byId("teaser-file");
    var status = byId("teaser-status");
    var result = byId("teaser-result");
    var badge = byId("teaser-badge");
    var count = byId("teaser-count");
    var topTitle = byId("teaser-top-title");
    var topMessage = byId("teaser-top-message");
    var logicLine = byId("teaser-logic");
    var remaining = byId("teaser-remaining");
    var cta = byId("teaser-cta");
    var fileName = byId("teaser-filename");
    var busy = false;

    function setStatus(text, error) {
      status.textContent = text || "";
      status.className = error ? "teaser-status error" : "teaser-status";
      status.hidden = !text;
    }

    function showLargeFile() {
      result.hidden = false;
      badge.textContent = "Large file";
      badge.className = "teaser-badge warning";
      count.textContent = "This workbook is large";
      topTitle.textContent = "Large workbooks hide performance issues";
      topMessage.textContent = "The free web check cannot scan this one safely. Open GIC XLSForm Optimize for the full diagnosis and safe fixes.";
      remaining.hidden = true;
      cta.hidden = false;
    }

    function showResult(data) {
      if (data.tooLargeForScan) {
        showLargeFile();
        return;
      }
      result.hidden = false;
      badge.textContent = data.severity === "warning" ? "Warning" :
        data.severity === "severe" ? "Severe" : "OK";
      badge.className = "teaser-badge " + (data.severity || "ok");
      if (data.issueCount === 0) {
        count.textContent = "No performance bottlenecks or logic traps found";
        topTitle.textContent = "This form looks healthy";
        topMessage.textContent = "We did not find common slow-form patterns, unreachable branches, or dead-end validation traps.";
        if (logicLine) logicLine.hidden = true;
        remaining.hidden = true;
        cta.hidden = true;
        return;
      }
      count.textContent = data.issueCount + " issue" +
        (data.issueCount === 1 ? "" : "s") + " detected";
      topTitle.textContent = data.top ? data.top.title : "Finding";
      topMessage.textContent = data.top ? data.top.message : "";
      if (logicLine) {
        if (data.logicSummary) {
          logicLine.hidden = false;
          logicLine.textContent = data.logicSummary;
        } else {
          logicLine.hidden = true;
        }
      }
      if (data.remaining > 0) {
        remaining.hidden = false;
        remaining.textContent = "+ " + data.remaining + " more issue" +
          (data.remaining === 1 ? "" : "s") + " found. Open GIC XLSForm Optimize to see every exact field, row, and fix safely offline.";
      } else {
        remaining.hidden = true;
      }
      cta.hidden = false;
    }

    function fail(message) {
      result.hidden = true;
      setStatus(message, true);
    }

    function handleFile(file) {
      if (busy || !file) return;
      var name = file.name || "workbook";
      fileName.textContent = name;
      var lower = name.toLowerCase();
      if (lower.endsWith(".xls") && !lower.endsWith(".xlsx")) {
        fail("This is an old .xls workbook. Save it as .xlsx in Excel or LibreOffice, then try again.");
        return;
      }
      if (!lower.endsWith(".xlsx") && !lower.endsWith(".xml")) {
        fail("Choose an .xlsx XLSForm workbook or .xml ODK XForm.");
        return;
      }
      if (file.size > MAX_BYTES) {
        showLargeFile();
        setStatus("", false);
        return;
      }
      if (!endpoint) {
        fail("The web check is not configured yet. Use the GIC XLSForm Optimize app.");
        return;
      }
      busy = true;
      result.hidden = true;
      setStatus("Scanning in memory…", false);
      countEvent("check_started");
      fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/octet-stream",
          "x-filename": name
        },
        body: file
      }).then(function (response) {
        return response.json().then(function (data) {
          if (!response.ok || !data.ok) {
            throw new Error((data && data.message) || "The web check could not read this workbook.");
          }
          return data;
        });
      }).then(function (data) {
        setStatus("", false);
        showResult(data);
        countResult(data);
      }).catch(function (error) {
        countEvent("check_error");
        fail(error && error.message ? error.message : "The web check is temporarily unavailable. Use the GIC XLSForm Optimize app.");
      }).finally(function () {
        busy = false;
        input.value = "";
      });
    }

    input.addEventListener("change", function () {
      handleFile(input.files && input.files[0]);
    });
    ["dragenter", "dragover"].forEach(function (eventName) {
      drop.addEventListener(eventName, function (event) {
        event.preventDefault();
        drop.classList.add("over");
      });
    });
    ["dragleave", "drop"].forEach(function (eventName) {
      drop.addEventListener(eventName, function (event) {
        event.preventDefault();
        drop.classList.remove("over");
      });
    });
    drop.addEventListener("drop", function (event) {
      handleFile(event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0]);
    });
    drop.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        input.click();
      }
    });
  });
})();
