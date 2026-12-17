import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3000);
const maxRequestBytes = 5 * 1024 * 1024;
const database = new DatabaseSync(path.join(root, "tickets.db"));
database.exec("PRAGMA foreign_keys = ON");
database.exec(`
  CREATE TABLE IF NOT EXISTS ticket_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_name TEXT NOT NULL,
    email TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 50),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tickets (
    ticket_id TEXT PRIMARY KEY,
    order_id INTEGER NOT NULL,
    ticket_type TEXT NOT NULL,
    ticket_number INTEGER NOT NULL,
    ticket_quantity INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'issued',
    created_at TEXT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES ticket_orders(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_tickets_order_id ON tickets(order_id);
`);
const allowedFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/style.css", ["style.css", "text/css; charset=utf-8"]],
  ["/script.js", ["script.js", "text/javascript; charset=utf-8"]],
  ["/qrcode-bundle.js", ["qrcode-bundle.js", "text/javascript; charset=utf-8"]],
  ["/qr-reader.html", ["qr-reader.html", "text/html; charset=utf-8"]],
  ["/qr-reader.css", ["qr-reader.css", "text/css; charset=utf-8"]],
  ["/qr-reader.js", ["qr-reader.js", "text/javascript; charset=utf-8"]],
]);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function respondJson(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

async function readJson(request) {
  if (!request.headers["content-type"]?.startsWith("application/json")) {
    throw new HttpError(415, "JSON形式のリクエストが必要です。");
  }

  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of request) {
    totalBytes += chunk.length;
    if (totalBytes > maxRequestBytes) {
      throw new HttpError(413, "リクエストのサイズが上限を超えています。");
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "リクエストのJSONを読み取れませんでした。");
  }
}

function validateEmailRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "リクエスト内容が正しくありません。");
  }

  const { customerName, email, tickets } = body;
  if (
    typeof customerName !== "string" ||
    !customerName.trim() ||
    customerName.length > 100
  ) {
    throw new HttpError(400, "お客様の名前が正しくありません。");
  }
  if (
    typeof email !== "string" ||
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    throw new HttpError(400, "メールアドレスが正しくありません。");
  }
  if (!Array.isArray(tickets) || tickets.length < 1 || tickets.length > 50) {
    throw new HttpError(400, "チケットは1〜50枚で指定してください。");
  }

  const validTickets = tickets.map((ticket, index) => {
    if (
      !ticket ||
      typeof ticket !== "object" ||
      typeof ticket.ticketId !== "string" ||
      !/^[A-Za-z0-9-]{1,80}$/.test(ticket.ticketId) ||
      typeof ticket.typeLabel !== "string" ||
      !ticket.typeLabel.trim() ||
      ticket.typeLabel.length > 100 ||
      !Number.isInteger(ticket.number) ||
      ticket.number !== index + 1 ||
      !Number.isInteger(ticket.quantity) ||
      ticket.quantity !== tickets.length ||
      typeof ticket.image !== "string"
    ) {
      throw new HttpError(400, "チケット情報が正しくありません。");
    }

    const imageMatch = ticket.image.match(/^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!imageMatch) {
      throw new HttpError(400, "QRコード画像の形式が正しくありません。");
    }
    const image = Buffer.from(imageMatch[1], "base64");
    if (image.length === 0 || image.length > 250 * 1024) {
      throw new HttpError(400, "QRコード画像のサイズが上限を超えています。");
    }

    return {
      ...ticket,
      imageContent: image.toString("base64"),
      contentId: `ticket-${index + 1}`,
    };
  });

  return { customerName: customerName.trim(), email, tickets: validTickets };
}

function buildEmailHtml(customerName, tickets) {
  const name = escapeHtml(customerName);
  const ticketRows = tickets
    .map(
      (ticket) => `
        <section style="margin:24px 0;padding:16px;border:1px solid #ddd;border-radius:8px">
          <h2 style="font-size:18px">${escapeHtml(ticket.typeLabel)} (${ticket.number}/${ticket.quantity})</h2>
          <p>チケットID: ${escapeHtml(ticket.ticketId)}</p>
          <img src="cid:${ticket.contentId}" alt="${escapeHtml(ticket.typeLabel)}のQRコード" width="280" style="max-width:100%;height:auto">
        </section>`,
    )
    .join("");

  return `
    <div style="font-family:Arial,sans-serif;color:#222">
      <p>${name} 様</p>
      <p>ライブチケットをお送りします。入場時に以下のQRコードをご提示ください。</p>
      ${ticketRows}
    </div>`;
}

async function sendEmail({ customerName, email, tickets }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    throw new HttpError(
      503,
      "メール送信が未設定です。RESEND_API_KEYとEMAIL_FROMを設定してください。"
    );
  }

  const attachments = tickets.map((ticket) => ({
    filename: `${ticket.ticketId}.png`,
    content: ticket.imageContent,
    content_id: ticket.contentId,
    content_type: "image/png",
  }));
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [email],
      subject: "ライブチケットをお送りします",
      html: buildEmailHtml(customerName, tickets),
      attachments,
    }),
  });

  if (!response.ok) {
    const details = (await response.text()).slice(0, 1000);
    console.error(`Resend API returned ${response.status}: ${details}`);
    throw new HttpError(
      502,
      "メール配信サービスでエラーが発生しました。送信元の設定をご確認ください。"
    );
  }
}

const insertOrder = database.prepare(`
  INSERT INTO ticket_orders (customer_name, email, quantity, created_at)
  VALUES (?, ?, ?, ?)
`);

const insertTicket = database.prepare(`
  INSERT INTO tickets (
    ticket_id,
    order_id,
    ticket_type,
    ticket_number,
    ticket_quantity,
    status,
    created_at
  ) VALUES (?, ?, ?, ?, ?, 'issued', ?)
`);

const updateTicketStatus = database.prepare(`
  UPDATE tickets SET status = ? WHERE ticket_id = ?
`);

function saveTicketOrder({ customerName, email, tickets }) {
  const createdAt = new Date().toISOString();
  try {
    database.exec("BEGIN");
    const order = insertOrder.run(
      customerName,
      email,
      tickets.length,
      createdAt,
    );

    for (const ticket of tickets) {
      insertTicket.run(
        ticket.ticketId,
        order.lastInsertRowid,
        ticket.typeLabel,
        ticket.number,
        ticket.quantity,
        createdAt,
      );
    }
    database.exec("COMMIT");
    return order.lastInsertRowid;
  } catch (error) {
    try {
      database.exec("ROLLBACK");
    } catch {
      // The transaction may already have been rolled back or committed.
    }
    if (String(error.message).includes("UNIQUE constraint failed")) {
      throw new HttpError(409, "チケットIDが重複しています。");
    }
    throw error;
  }
}

function updateTicketStatuses(tickets, status) {
  try {
    database.exec("BEGIN");
    for (const ticket of tickets) {
      updateTicketStatus.run(status, ticket.ticketId);
    }
    database.exec("COMMIT");
  } catch (error) {
    try {
      database.exec("ROLLBACK");
    } catch {
      // The transaction may already have been rolled back or committed.
    }
    throw error;
  }
}

async function handleRequest(request, response) {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  if (url.pathname === "/api/send-ticket-email") {
    if (request.method !== "POST") {
      response.writeHead(405, { Allow: "POST" });
      response.end();
      return;
    }

    const body = validateEmailRequest(await readJson(request));
    saveTicketOrder(body);
    try {
      await sendEmail(body);
      updateTicketStatuses(body.tickets, "emailed");
    } catch (error) {
      updateTicketStatuses(body.tickets, "email_failed");
      throw error;
    }
    respondJson(response, 200, { ok: true });
    return;
  }

  if (request.method !== "GET") {
    response.writeHead(405, { Allow: "GET, POST" });
    response.end();
    return;
  }

  const file = allowedFiles.get(url.pathname);
  if (!file) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  const content = await readFile(path.join(root, file[0]));
  response.writeHead(200, {
    "Content-Type": file[1],
    "X-Content-Type-Options": "nosniff",
  });
  response.end(content);
}

createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    if (error instanceof HttpError) {
      respondJson(response, error.status, { error: error.message });
      return;
    }
    console.error("Request failed:", error);
    if (!response.headersSent) {
      respondJson(response, 500, { error: "サーバーでエラーが発生しました。" });
    } else {
      response.destroy();
    }
  });
}).listen(port, () => {
  console.log(`Ticket app is listening on http://localhost:${port}`);
});
