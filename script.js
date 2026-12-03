const form = document.querySelector("#ticket-form");
const nameInput = document.querySelector("#customer-name");
const typeSelect = document.querySelector("#ticket-type");
const quantityInput = document.querySelector("#quantity");
const emailInput = document.querySelector("#email");
const resultMessage = document.querySelector("#result-message");
const ticketList = document.querySelector("#ticket-list");
const submitButton = form.querySelector('button[type="submit"]');

const MAX_QUANTITY = 50; // 一度に発行できる枚数の上限（誤入力で大量生成しないため）

function showError(message) {
  resultMessage.textContent = message;
  resultMessage.dataset.error = "true";
  ticketList.replaceChildren();
}

function showMessage(message) {
  resultMessage.textContent = message;
  resultMessage.dataset.error = "false";
}

function createTicketId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return "T-" + window.crypto.randomUUID();
  }
  return (
    "T-" +
    Date.now().toString(36).toUpperCase() +
    "-" +
    Math.floor(Math.random() * 1000000)
  );
}

// 入力された情報すべてを、QRコードに格納する文字列に組み立てる
// スマホで読み取ると、この内容がそのまま表示される
function buildQrText(input, ticketId, number, quantity) {
  return [
    "ライブチケット",
    `名前: ${input.name}`,
    `チケット: ${input.typeLabel}`,
    `枚数: ${quantity}`,
    `番号: ${number}/${quantity}`,
    `メールアドレス: ${input.email}`,
    `チケットID: ${ticketId}`,
  ].join("\n");
}

// 1枚分の表示（QRコード＋格納した内容＋ダウンロードボタン）を作る
async function createTicketElement(input, ticketId, number, quantity) {
  const qrText = buildQrText(input, ticketId, number, quantity);

  const item = document.createElement("li");
  item.className = "ticket";

  const info = document.createElement("div");
  info.className = "ticket-info";
  info.textContent = `${input.name} 様 / ${input.typeLabel} / ${number}枚目`;
  item.appendChild(info);

  const qrElement = document.createElement("div");
  qrElement.className = "qr-code";
  const canvas = document.createElement("canvas");
  qrElement.appendChild(canvas);
  item.appendChild(qrElement);

  // 入力情報すべてを格納したQRコードを生成する
  await QRCodeLib.toCanvas(canvas, qrText, {
    width: 280,
    margin: 2,
    errorCorrectionLevel: "M",
  });
  // テストや確認からも中身を追えるよう、QRの内容を要素に保持する
  canvas.dataset.qrText = qrText;

  // QRコードに格納した内容を画面にも表示する（読み取り結果と同じもの）
  const content = document.createElement("pre");
  content.className = "qr-content";
  content.textContent = qrText;
  item.appendChild(content);

  // PNGダウンロード
  const downloadButton = document.createElement("button");
  downloadButton.type = "button";
  downloadButton.className = "download-button";
  downloadButton.textContent = "QRコードをPNGでダウンロード";
  downloadButton.addEventListener("click", () => {
    const link = document.createElement("a");
    link.download = `qr-code-${ticketId}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  });
  item.appendChild(downloadButton);

  return item;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const input = {
    name: nameInput.value.trim(),
    type: typeSelect.value,
    typeLabel: typeSelect.selectedOptions[0]
      ? typeSelect.selectedOptions[0].textContent.trim()
      : "",
    email: emailInput.value.trim(),
  };
  const quantity = Number(quantityInput.value);

  // 入力検証（HTMLの required だけに頼らず、JS側でも確認する）
  if (!input.name) {
    showError("お客様の名前を入力してください。");
    return;
  }
  if (!input.type) {
    showError("チケットを選択してください。");
    return;
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    showError(`発行枚数は1〜${MAX_QUANTITY}の整数で入力してください。`);
    return;
  }
  if (!input.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
    showError("配布先メールアドレスを正しく入力してください。");
    return;
  }
  if (!window.QRCodeLib) {
    showError(
      "QRコード生成ライブラリを読み込めませんでした。ネットワーク接続を確認してください。"
    );
    return;
  }

  submitButton.disabled = true;
  showMessage("チケットを発行しています…");
  ticketList.replaceChildren();

  try {
    for (let i = 0; i < quantity; i++) {
      const ticketId = createTicketId();
      const element = await createTicketElement(input, ticketId, i + 1, quantity);
      ticketList.appendChild(element);
    }
    showMessage(
      `${quantity}件のチケットを発行しました。QRコードには入力した情報すべてが入っています。`
    );
  } catch (error) {
    showError(
      `チケットを発行できませんでした: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  } finally {
    submitButton.disabled = false;
  }
});
