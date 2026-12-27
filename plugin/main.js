// Bob OCR plugin backed by Baidu AI Studio's hosted PaddleOCR job API.
// The screenshot is sent directly to AI Studio. No local model or helper
// process is involved. Only text is returned.

var AISTUDIO_JOBS_URL = "https://paddleocr.aistudio-app.com/api/v2/ocr/jobs";
var DEFAULT_MODEL = "PP-OCRv6";
var COMPATIBLE_MODELS = ["PP-OCRv6", "PP-OCRv5"];
var PLUGIN_TIMEOUT_SECONDS = 300;
var JOB_DEADLINE_MS = 285000;
var SUBMIT_TIMEOUT_SECONDS = 90;
var POLL_TIMEOUT_SECONDS = 45;
var DOWNLOAD_TIMEOUT_SECONDS = 60;
var POLL_INTERVAL_SECONDS = 1.5;
var MAX_TRANSIENT_POLL_ERRORS = 4;

var SUPPORTED_LANGUAGES = [
  "auto", "zh-Hans", "zh-Hant", "en", "ja", "ko",
  "fr", "de", "es", "it", "pt", "ru", "ar", "nl",
  "pl", "th", "vi", "tr"
];
var PP_OCR_V5_LANGUAGES = ["auto", "zh-Hans", "zh-Hant", "en", "ja"];

function supportLanguages() {
  if (getSelectedModel() === "PP-OCRv5") return PP_OCR_V5_LANGUAGES;
  return SUPPORTED_LANGUAGES;
}

function pluginTimeoutInterval() {
  return PLUGIN_TIMEOUT_SECONDS;
}

function readOption(name, fallback) {
  if (typeof $option === "undefined" || !$option) return fallback;
  var value = $option[name];
  return (value === undefined || value === null) ? fallback : value;
}

function cleanToken(value) {
  var token = String(value || "").replace(/^\s+|\s+$/g, "");
  token = token.replace(/^(?:Bearer|token)\s+/i, "");
  if (token.length >= 2 && token.charAt(0) === token.charAt(token.length - 1) &&
      (token.charAt(0) === '"' || token.charAt(0) === "'")) {
    token = token.substring(1, token.length - 1).replace(/^\s+|\s+$/g, "");
  }
  return token;
}

function getToken() {
  return cleanToken(readOption("apiToken", ""));
}

function getSelectedModel() {
  var model = String(readOption("model", DEFAULT_MODEL)).replace(/^\s+|\s+$/g, "");
  return COMPATIBLE_MODELS.indexOf(model) >= 0 ? model : DEFAULT_MODEL;
}

function parseJSON(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === "object") return value;
  if (typeof $data !== "undefined" && $data.isData && $data.isData(value)) {
    var utf8 = value.toUTF8();
    if (utf8 === undefined || utf8 === null) return null;
    value = utf8;
  }
  if (typeof value !== "string") return null;
  try {
    return JSON.parse(value);
  } catch (e) {
    return null;
  }
}

function responseBody(resp) {
  return parseJSON(resp && resp.data);
}

function statusCode(resp) {
  return resp && resp.response && resp.response.statusCode;
}

function shortText(value, limit) {
  var text = String(value === undefined || value === null ? "" : value)
    .replace(/\s+/g, " ")
    .replace(/^\s+|\s+$/g, "");
  return text.length > limit ? text.substring(0, limit) + "…" : text;
}

function markAPIError(error, code, detail) {
  if (code !== undefined && code !== null) error.code = code;
  if (Number(code) === 10007 ||
      /(模型不存在|模型参数错误|不支持该模型|模型不可用|无权限使用该模型|模型已下线|model.*(?:not found|unavailable|unsupported))/i.test(detail)) {
    error.modelUnavailable = true;
  }
  return error;
}

function errorFromAPI(httpStatus, body) {
  var code = body && (body.code !== undefined ? body.code : body.errorCode);
  var detail = shortText(body && (body.msg || body.message || body.errorMsg || body.error), 240);
  var message;
  if (httpStatus === 401 || Number(code) === 401) {
    return markAPIError({
      type: "secretKey",
      message: "AI Studio Access Token 无效或已过期，请在插件设置中更新。"
    }, code, detail);
  }
  if (Number(code) === 12001) {
    return markAPIError({
      type: "api",
      message: "AI Studio 今日免费额度可能已经用完，请稍后再试或改用其他 OCR 服务。"
    }, code, detail);
  }
  if (httpStatus === 429 || Number(code) === 12002) {
    return markAPIError({
      type: "network",
      message: "AI Studio 当前请求过多或过于频繁，请稍等片刻再试。"
    }, code, detail);
  }
  if (httpStatus === 413 || Number(code) === 10003) {
    return markAPIError({
      type: "param",
      message: "AI Studio 无法接受这张图片的大小，请缩小截图后重试。"
    }, code, detail);
  }
  if (httpStatus >= 500) {
    return markAPIError({
      type: "network",
      message: "AI Studio 在线 OCR 服务暂时不可用，请稍后再试。"
    }, code, detail);
  }
  message = "AI Studio 在线 OCR 请求失败";
  if (httpStatus) message += "（HTTP " + httpStatus + "）";
  if (code !== undefined && code !== null) message += "，错误码 " + code;
  if (detail) message += "：" + detail;
  return markAPIError({ type: "api", message: message }, code, detail);
}

function probeModel(model, token, callback) {
  var probeImage;
  try {
    probeImage = $file.read("/probe.png");
  } catch (e) {
    probeImage = null;
  }
  if (!probeImage) {
    callback({ type: "api", message: "内置验证测试图片不可用，请重新安装插件。" });
    return;
  }
  runOCRWithModel(
    { image: probeImage, from: "auto", detectFrom: "en" },
    function (result) {
      if (result && result.result) callback(null);
      else callback(result && result.error ? result.error : {
        type: "api",
        message: "模型验证没有返回可用结果。"
      });
    },
    model,
    token
  );
}

function verifySelectedModel(model, token, completion) {
  probeModel(model, token, function (error) {
    if (!error) {
      completion({ result: true });
      return;
    }
    if (!error.modelUnavailable) {
      completion({ result: false, error: error });
      return;
    }

    var alternatives = [];
    for (var i = 0; i < COMPATIBLE_MODELS.length; i++) {
      if (COMPATIBLE_MODELS[i] !== model) alternatives.push(COMPATIBLE_MODELS[i]);
    }
    function tryAlternative(index) {
      if (index >= alternatives.length) {
        completion({
          result: false,
          error: {
            type: "api",
            message: "当前模型 " + model + " 不可用，兼容备选模型也未通过检测。请稍后重试或更新插件。"
          }
        });
        return;
      }
      var alternative = alternatives[index];
      probeModel(alternative, token, function (alternativeError) {
        if (!alternativeError) {
          completion({
            result: false,
            error: {
              type: "api",
              message: "当前模型 " + model + " 已不可用；检测到 " + alternative +
                " 当前可用。请在“模型”设置中手动改选为 " + alternative + "。"
            }
          });
          return;
        }
        if (alternativeError.modelUnavailable) {
          tryAlternative(index + 1);
          return;
        }
        completion({ result: false, error: alternativeError });
      });
    }
    tryAlternative(0);
  });
}

function pluginValidate(completion) {
  var token = getToken();
  if (!token) {
    completion({
      result: false,
      error: {
        type: "secretKey",
        message: "尚未设置 AI Studio Access Token，请先在插件设置中填写。"
      }
    });
    return;
  }

  // First verify the token with a read-only request. A valid token gets
  // 404 / code 11001 for this non-existent job; an invalid token gets 401.
  // Then use a built-in synthetic image to verify that the selected model is
  // actually accepted by the current API before reporting success.
  $http.request({
    method: "GET",
    url: AISTUDIO_JOBS_URL + "/__bob_plugin_validate__",
    header: { "Authorization": "Bearer " + token },
    timeout: 15,
    handler: function (resp) {
      if (resp.error) {
        completion({
          result: false,
          error: {
            type: "network",
            message: "无法连接 AI Studio，请检查网络后重试。"
          }
        });
        return;
      }
      var status = statusCode(resp);
      var body = responseBody(resp);
      var code = body && body.code;
      if (status === 404 && Number(code) === 11001) {
        verifySelectedModel(getSelectedModel(), token, completion);
      } else {
        var error = errorFromAPI(status, body);
        completion({ result: false, error: error });
      }
    }
  });
}

function dataByte(data, index) {
  try {
    if (data && typeof data.readUInt8 === "function") {
      return data.readUInt8(index);
    }
  } catch (e) {}
  return -1;
}

function imageFileInfo(image) {
  // AI Studio detects the image type from the upload filename, so preserve
  // the real format when Bob supplies JPEG, WebP, BMP, or TIFF data.
  var b0 = dataByte(image, 0);
  var b1 = dataByte(image, 1);
  var b2 = dataByte(image, 2);
  var b3 = dataByte(image, 3);
  if (b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47) {
    return { filename: "bob-ocr.png", mime: "image/png" };
  }
  if (b0 === 0xff && b1 === 0xd8 && b2 === 0xff) {
    return { filename: "bob-ocr.jpg", mime: "image/jpeg" };
  }
  if (b0 === 0x47 && b1 === 0x49 && b2 === 0x46 && b3 === 0x38) {
    return { filename: "bob-ocr.gif", mime: "image/gif" };
  }
  if (b0 === 0x42 && b1 === 0x4d) {
    return { filename: "bob-ocr.bmp", mime: "image/bmp" };
  }
  if ((b0 === 0x49 && b1 === 0x49) || (b0 === 0x4d && b1 === 0x4d)) {
    return { filename: "bob-ocr.tiff", mime: "image/tiff" };
  }
  if (b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46 &&
      dataByte(image, 8) === 0x57 && dataByte(image, 9) === 0x45 &&
      dataByte(image, 10) === 0x42 && dataByte(image, 11) === 0x50) {
    return { filename: "bob-ocr.webp", mime: "image/webp" };
  }
  return { filename: "bob-ocr.png", mime: "image/png" };
}

function stopTimer(state) {
  if (state.timerId !== null && state.timerId !== undefined) {
    try {
      $timer.invalidate(state.timerId);
    } catch (e) {}
    state.timerId = null;
  }
}

function finishError(state, completion, type, message, extra) {
  if (state.settled) return;
  state.settled = true;
  stopTimer(state);
  var error = { type: type, message: message };
  if (extra) {
    for (var key in extra) {
      if (Object.prototype.hasOwnProperty.call(extra, key)) error[key] = extra[key];
    }
  }
  completion({ error: error });
}

function finishSuccess(state, completion, query, texts) {
  if (state.settled) return;
  state.settled = true;
  stopTimer(state);
  if (!texts.length) {
    completion({ error: { type: "notFound", message: "AI Studio 未识别到文字。" } });
    return;
  }
  var output = [];
  for (var i = 0; i < texts.length; i++) {
    output.push({ text: texts[i] });
  }
  completion({
    result: {
      from: query.detectFrom || query.from || "auto",
      texts: output
    }
  });
}

function appendOCRResults(parsed, texts) {
  var result = parsed && parsed.result ? parsed.result : parsed;
  if (!result || Object.prototype.toString.call(result.ocrResults) !== "[object Array]") {
    return false;
  }
  for (var p = 0; p < result.ocrResults.length; p++) {
    var page = result.ocrResults[p] || {};
    var pruned = page.prunedResult || page;
    var recTexts = pruned.rec_texts;
    if (Object.prototype.toString.call(recTexts) !== "[object Array]") continue;
    for (var t = 0; t < recTexts.length; t++) {
      var text = String(recTexts[t] === undefined || recTexts[t] === null ? "" : recTexts[t])
        .replace(/^\s+|\s+$/g, "");
      if (text) texts.push(text);
    }
  }
  return true;
}

function extractTexts(resultText) {
  var raw = resultText;
  if (typeof $data !== "undefined" && $data.isData && $data.isData(raw)) {
    raw = raw.toUTF8();
  }
  var texts = [];
  // Bob parses a single-line JSONL response into an object; a multi-line
  // JSONL response remains a string. Accept both forms.
  if (raw && typeof raw === "object") {
    if (Object.prototype.toString.call(raw) === "[object Array]") {
      for (var a = 0; a < raw.length; a++) {
        if (!appendOCRResults(raw[a], texts)) return null;
      }
      return texts;
    }
    return appendOCRResults(raw, texts) ? texts : null;
  }
  if (typeof raw !== "string") return null;
  var rows = raw.split(/\r?\n/);
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i].replace(/^\s+|\s+$/g, "");
    if (!row) continue;
    var parsed;
    try {
      parsed = JSON.parse(row);
    } catch (e) {
      return null;
    }
    if (!appendOCRResults(parsed, texts)) return null;
  }
  return texts;
}

function schedulePoll(state, completion, query, token) {
  if (state.settled) return;
  var remaining = state.deadline - Date.now();
  if (remaining <= 0) {
    finishError(state, completion, "network", "等待 AI Studio 在线识别超时，请稍后重试。");
    return;
  }
  var wait = Math.min(POLL_INTERVAL_SECONDS * 1000, remaining);
  state.timerId = $timer.schedule({
    interval: wait / 1000,
    repeats: false,
    handler: function () {
      state.timerId = null;
      pollJob(state, completion, query, token);
    }
  });
}

function downloadResult(state, completion, query, url) {
  $http.request({
    method: "GET",
    url: url,
    // Deliberately no Authorization header: result URLs are pre-signed BOS
    // links and must not receive the AI Studio bearer token.
    // Content-Type is explicitly blank because Bob otherwise adds a default
    // application/x-www-form-urlencoded header, which also breaks the BOS
    // signature (HTTP 403 SignatureDoesNotMatch).
    header: {
      "Accept": "application/json, text/plain, */*",
      "Content-Type": ""
    },
    timeout: DOWNLOAD_TIMEOUT_SECONDS,
    handler: function (resp) {
      if (state.settled) return;
      if (resp.error) {
        finishError(state, completion, "network", "在线识别完成，但下载识别结果失败，请稍后重试。");
        return;
      }
      var status = statusCode(resp);
      if (status !== 200) {
        finishError(state, completion, "network", "在线识别完成，但下载识别结果失败（HTTP " + status + "）。");
        return;
      }
      var texts = extractTexts(resp.data);
      if (texts === null) {
        finishError(state, completion, "api", "无法解析 AI Studio 返回的识别结果，平台接口可能已更新。");
        return;
      }
      $log.info("[AI Studio OCR] lines=" + texts.length + " complete");
      finishSuccess(state, completion, query, texts);
    }
  });
}

function buildMultipartBody(image, modelName) {
  var info = imageFileInfo(image);
  var boundary = "----BobAIStudioBoundary" + Date.now() + Math.floor(Math.random() * 1000000000);
  var optionalPayload = JSON.stringify({
    useDocOrientationClassify: false,
    useDocUnwarping: false,
    useTextlineOrientation: false
  });
  var head = "--" + boundary + "\r\n" +
    "Content-Disposition: form-data; name=\"model\"\r\n\r\n" + modelName + "\r\n" +
    "--" + boundary + "\r\n" +
    "Content-Disposition: form-data; name=\"optionalPayload\"\r\n\r\n" + optionalPayload + "\r\n" +
    "--" + boundary + "\r\n" +
    "Content-Disposition: form-data; name=\"file\"; filename=\"" + info.filename + "\"\r\n" +
    "Content-Type: " + info.mime + "\r\n\r\n";
  var body = $data.fromUTF8(head);
  body.appendData(image);
  body.appendData($data.fromUTF8("\r\n--" + boundary + "--\r\n"));
  return {
    boundary: boundary,
    body: body
  };
}

function pollJob(state, completion, query, token) {
  if (state.settled) return;
  if (Date.now() >= state.deadline) {
    finishError(state, completion, "network", "等待 AI Studio 在线识别超时，请稍后重试。");
    return;
  }
  $http.request({
    method: "GET",
    url: AISTUDIO_JOBS_URL + "/" + encodeURIComponent(state.jobId),
    header: { "Authorization": "Bearer " + token },
    timeout: POLL_TIMEOUT_SECONDS,
    handler: function (resp) {
      if (state.settled) return;
      if (resp.error) {
        state.pollErrors++;
        if (state.pollErrors > MAX_TRANSIENT_POLL_ERRORS) {
          finishError(state, completion, "network", "查询 AI Studio 在线识别状态时网络连接失败。");
        } else {
          schedulePoll(state, completion, query, token);
        }
        return;
      }
      var status = statusCode(resp);
      var body = responseBody(resp);
      if (status !== 200) {
        if ((status === 429 || status >= 500) && state.pollErrors < MAX_TRANSIENT_POLL_ERRORS) {
          state.pollErrors++;
          schedulePoll(state, completion, query, token);
        } else {
          var e = errorFromAPI(status, body);
          finishError(state, completion, e.type, e.message, e);
        }
        return;
      }
      state.pollErrors = 0;
      var data = body && body.data;
      if (!data || typeof data !== "object") {
        finishError(state, completion, "api", "AI Studio 返回了无法解析的任务状态。");
        return;
      }
      var jobState = String(data.state || "").toLowerCase();
      if (jobState === "done") {
        var urls = data.resultUrl || {};
        if (!urls.jsonUrl) {
          finishError(state, completion, "api", "在线识别完成，但平台没有返回文字结果地址。");
          return;
        }
        downloadResult(state, completion, query, String(urls.jsonUrl));
        return;
      }
      if (jobState === "failed") {
        var detail = shortText(data.errorMsg || "在线任务失败", 220);
        var failure = { type: "api", message: "AI Studio 在线识别失败：" + detail };
        if (/模型/.test(detail) && /(不存在|不可用|不支持|下线|参数错误)/.test(detail)) {
          failure.modelUnavailable = true;
        }
        finishError(state, completion, failure.type, failure.message, failure);
        return;
      }
      schedulePoll(state, completion, query, token);
    }
  });
}

function runOCRWithModel(query, completion, modelName, tokenOverride) {
  if (!query || !query.image ||
      (typeof $data !== "undefined" && $data.isData && !$data.isData(query.image))) {
    completion({ error: { type: "param", message: "OCR 图片输入无效。" } });
    return;
  }
  var token = tokenOverride || getToken();
  if (!token) {
    completion({
      error: {
        type: "secretKey",
        message: "尚未设置 AI Studio Access Token，请先在插件设置中填写。"
      }
    });
    return;
  }

  var state = {
    settled: false,
    timerId: null,
    jobId: null,
    pollErrors: 0,
    deadline: Date.now() + JOB_DEADLINE_MS
  };
  var multipart;
  try {
    multipart = buildMultipartBody(query.image, modelName);
  } catch (e) {
    finishError(state, completion, "param", "无法读取图片数据或构造上传请求。");
    return;
  }

  $http.request({
    method: "POST",
    url: AISTUDIO_JOBS_URL,
    header: {
      "Authorization": "Bearer " + token,
      "Accept": "application/json",
      "Content-Type": "multipart/form-data; boundary=" + multipart.boundary
    },
    // Build multipart bytes explicitly. Bob's files/body multipart encoder
    // produced a 10007 model-parameter error with this API, while the same
    // bytes sent as a raw $data body are accepted by AI Studio.
    body: multipart.body,
    timeout: SUBMIT_TIMEOUT_SECONDS,
    handler: function (resp) {
      if (state.settled) return;
      if (resp.error) {
        finishError(state, completion, "network", "无法连接 AI Studio，请检查网络后重试。");
        return;
      }
      var status = statusCode(resp);
      var body = responseBody(resp);
      var code = body && body.code;
      var jobId = body && body.data && body.data.jobId;
      if (status !== 200 || (code !== undefined && code !== null && Number(code) !== 0) || !jobId) {
        var e = errorFromAPI(status, body);
        finishError(state, completion, e.type, e.message, e);
        return;
      }
      state.jobId = String(jobId);
      $log.info("[AI Studio OCR] submitted model=" + modelName);
      schedulePoll(state, completion, query, token);
    }
  });
}

function ocr(query, completion) {
  runOCRWithModel(query, completion, getSelectedModel());
}
