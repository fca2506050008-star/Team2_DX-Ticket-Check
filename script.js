const form = document.querySelector("#qr-form");
const input = document.querySelector("#qr-input");
const qrCodeElement = document.querySelector("#qr-code");
const result = document.querySelector("#result");
const generateButton = document.querySelector("#generate-button");
const downloadButton = document.querySelector("#download-button");
const status = document.querySelector("#status");

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = input.value;

  if (!text.trim()) {
    status.textContent = "文字列を入力してください。";
    status.dataset.error = "true";
    result.hidden = true;
    downloadButton.disabled = true;
    return;
  }

  if (!window.QRCode) {
    status.textContent =
      "QRコード生成ライブラリを読み込めませんでした。ネットワーク接続を確認してください。";
    status.dataset.error = "true";
    result.hidden = true;
    downloadButton.disabled = true;
    return;
  }

  generateButton.disabled = true;
  status.textContent = "QRコードを生成しています…";
  status.dataset.error = "false";
  result.hidden = true;
  downloadButton.disabled = true;

  try {
    qrCodeElement.replaceChildren();
    new QRCode(qrCodeElement, {
      text,
      width: 280,
      height: 280,
      colorDark: "#000000",
      colorLight: "#ffffff",
      correctLevel: QRCode.CorrectLevel.M,
    });
    if (!qrCodeElement.querySelector("canvas")) {
      throw new Error("このブラウザではQRコードを画像にできません。");
    }
    result.hidden = false;
    downloadButton.disabled = false;
    status.textContent = "QRコードを生成しました。";
  } catch (error) {
    status.textContent = `QRコードを生成できませんでした: ${
      error instanceof Error ? error.message : String(error)
    }`;
    status.dataset.error = "true";
  } finally {
    generateButton.disabled = false;
  }
});

downloadButton.addEventListener("click", () => {
  if (downloadButton.disabled) return;

  const link = document.createElement("a");
  link.download = "qr-code.png";
  const generatedCanvas = qrCodeElement.querySelector("canvas");
  if (!generatedCanvas) {
    status.textContent = "PNG画像を取得できませんでした。";
    status.dataset.error = "true";
    return;
  }

  link.href = generatedCanvas.toDataURL("image/png");
  link.click();
});
