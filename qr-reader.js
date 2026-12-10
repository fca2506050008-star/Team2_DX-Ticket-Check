// QRコードを読み取り、中身の文字列を表示するだけの画面
const video = document.querySelector("#camera");
const placeholder = document.querySelector("#camera-placeholder");
const startButton = document.querySelector("#start-button");
const stopButton = document.querySelector("#stop-button");
const imageInput = document.querySelector("#image-input");
const statusEl = document.querySelector("#status");
const qrTextEl = document.querySelector("#qr-text");

const SCAN_INTERVAL_MS = 200; // カメラ映像を解析する間隔

let stream = null;
let scanTimer = null;

const canvas = document.createElement("canvas");
const context = canvas.getContext("2d", { willReadFrequently: true });

function showStatus(message, isError = false) {
  statusEl.textContent = message;
  statusEl.dataset.error = String(isError);
}

function showQrText(text) {
  qrTextEl.textContent = text;
  qrTextEl.hidden = false;
  showStatus("読み取りました。");
}

/* ---------- QRコードの解析 ---------- */

let detectorPromise = null;

// ブラウザ標準の BarcodeDetector がQRに対応していれば使う（無ければ null）
function getDetector() {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      if (!("BarcodeDetector" in window)) return null;
      try {
        const formats = await window.BarcodeDetector.getSupportedFormats();
        return formats.includes("qr_code")
          ? new window.BarcodeDetector({ formats: ["qr_code"] })
          : null;
      } catch {
        return null;
      }
    })();
  }
  return detectorPromise;
}

// 映像や画像からQRの文字列を取り出す。見つからなければ null
async function decodeQr(source, width, height) {
  const detector = await getDetector();
  if (detector) {
    try {
      const codes = await detector.detect(source);
      if (codes.length > 0) return codes[0].rawValue;
      if (!window.jsQR) return null;
    } catch {
      // 失敗したら jsQR で再挑戦する
    }
  }

  if (!window.jsQR) {
    throw new Error(
      "QRコード解析ライブラリを読み込めませんでした。ネットワーク接続を確認してください。"
    );
  }
  canvas.width = width;
  canvas.height = height;
  context.drawImage(source, 0, 0, width, height);
  const image = context.getImageData(0, 0, width, height);
  const code = window.jsQR(image.data, width, height, {
    inversionAttempts: "attemptBoth",
  });
  return code ? code.data : null;
}

/* ---------- カメラ ---------- */

async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showStatus(
      "この画面ではカメラを使えません。https:// か localhost で開いてください。画像からの読み取りは使えます。",
      true
    );
    return;
  }

  startButton.disabled = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } }, // スマホでは背面カメラ
      audio: false,
    });
  } catch (error) {
    startButton.disabled = false;
    showStatus(
      error && error.name === "NotAllowedError"
        ? "カメラの使用が許可されませんでした。ブラウザの設定で許可してください。"
        : "カメラを起動できませんでした。",
      true
    );
    return;
  }

  video.srcObject = stream;
  await video.play();
  placeholder.hidden = true;
  startButton.hidden = true;
  startButton.disabled = false;
  stopButton.hidden = false;
  showStatus("QRコードをカメラに映してください。");
  scanTimer = setTimeout(scanFrame, SCAN_INTERVAL_MS);
}

function stopCamera() {
  clearTimeout(scanTimer);
  scanTimer = null;
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  video.srcObject = null;
  placeholder.hidden = false;
  startButton.hidden = false;
  stopButton.hidden = true;
}

async function scanFrame() {
  if (!stream) return;
  if (video.readyState >= video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
    try {
      const text = await decodeQr(video, video.videoWidth, video.videoHeight);
      if (text) {
        showQrText(text);
        if (navigator.vibrate) navigator.vibrate(150);
        stopCamera(); // 1つ読めたら止める（続けて読むときは再度ボタンを押す）
        return;
      }
    } catch (error) {
      showStatus(error.message, true);
      stopCamera();
      return;
    }
  }
  scanTimer = setTimeout(scanFrame, SCAN_INTERVAL_MS);
}

/* ---------- 画像ファイル ---------- */

async function readImageFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const text = await decodeQr(image, image.naturalWidth, image.naturalHeight);
    if (text) {
      showQrText(text);
    } else {
      showStatus("画像からQRコードが見つかりませんでした。", true);
    }
  } catch (error) {
    showStatus(
      error instanceof Error && error.message.includes("ライブラリ")
        ? error.message
        : "画像を読み込めませんでした。",
      true
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* ---------- イベント ---------- */

startButton.addEventListener("click", startCamera);
stopButton.addEventListener("click", stopCamera);

imageInput.addEventListener("change", () => {
  const file = imageInput.files[0];
  if (file) readImageFile(file);
  imageInput.value = ""; // 同じ画像をもう一度選べるようにする
});
