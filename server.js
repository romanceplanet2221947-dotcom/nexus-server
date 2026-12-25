const WebSocket = require('ws');
const port = process.env.PORT || 8000;
const wss = new WebSocket.Server({ port });

const accounts = new Map();
const clients = new Map();

function cleanPhone(raw) {
  let d = (raw || '').replace(/\D/g, '');
  if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
  return d.length >= 5 ? '+' + d : '';
}

function broadcast(msg) {
  for (const [ws] of clients) {
    if (ws.readyState === WebSocket.OPEN) ws.send(msg);
  }
}

function broadcastUsers() {
  const list = [...clients.values()].filter(u => u.phone).map(u => `${u.nick}:${u.phone}`).join(',');
  broadcast(`U|${list}`);
}

wss.on('connection', (ws) => {
  clients.set(ws, { nick: '', phone: '' });

  ws.on('message', (raw) => {
    const line = raw.toString().trim();
    const p = line.split('|');

    if (p[0] === 'REG' && p.length >= 4) {
      const nick = p[1].trim(), ph = cleanPhone(p[2]), pass = p[3];
      if (nick.length < 2 || !ph || pass.length < 2) return ws.send('AUTH_ERR|Заполните ник, телефон (+7...) и пароль');
      if (accounts.has(ph)) return ws.send('AUTH_ERR|Этот номер уже зарегистрирован');
      accounts.set(ph, { nick, phone: ph, pass });
      clients.set(ws, { nick, phone: ph });
      ws.send(`AUTH_OK|${nick}|${ph}`);
      broadcastUsers();
    } else if (p[0] === 'LOGIN' && p.length >= 3) {
      const q = p[1].trim().replace(/^@/, ''), pass = p[2], cph = cleanPhone(q);
      let acc = [...accounts.values()].find(a => a.phone === cph || a.nick.toLowerCase() === q.toLowerCase());
      if (!acc) {
        const ph = cph || '+7' + Math.floor(1000000000 + Math.random() * 9000000000);
        acc = { nick: q || 'User', phone: ph, pass };
        accounts.set(ph, acc);
      } else if (acc.pass !== pass) {
        return ws.send('AUTH_ERR|Неверный пароль');
      }
      clients.set(ws, { nick: acc.nick, phone: acc.phone });
      ws.send(`AUTH_OK|${acc.nick}|${acc.phone}`);
      broadcastUsers();
    } else if (p[0] === 'FIND' && p.length >= 2) {
      const q = p[1].trim().replace(/^@/, ''), cph = cleanPhone(q);
      const hit = [...clients.values()].find(u => u.phone && (u.phone === cph || u.nick.toLowerCase() === q.toLowerCase()));
      ws.send(hit ? `OK|${hit.phone}|${hit.nick}` : `ERR|Пользователь не найден: ${q}`);
    } else if (p[0] === 'DM' && p.length >= 5) {
      const [, toPh, frPh, frNick, txt] = line.split('|');
      const target = [...clients.entries()].find(([, u]) => u.phone === toPh);
      if (target && target[0].readyState === WebSocket.OPEN) {
        target[0].send(`DM|${frPh}|${frNick}|${frNick}|${txt}`);
        ws.send(`DM|${toPh}|${target[1].nick}|${frNick}|${txt}`);
      } else {
        ws.send('ERR|Пользователь сейчас не в сети');
      }
    } else if (p[0] === 'MSG') {
      broadcast(line);
    }
  });

  ws.on('close', () => {
    clients.delete(ws);
    broadcastUsers();
  });
});

console.log('NEXUS Koyeb Server listening on', port);
