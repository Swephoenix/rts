const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const db = require('./database');

const app = express();
app.use(express.static(__dirname));

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const SPAWN_POSITIONS = [
  { x: 1000, y: 1000 },
  { x: 3000, y: 1000 },
  { x: 1000, y: 3000 },
  { x: 3000, y: 3000 },
  { x: 2000, y: 500 },
  { x: 2000, y: 3500 }
];

let nextId = 1;
const players = {};
const sessionToUser = {};

let sharedBuildings = db.getAllBuildings();
let sharedStockpiles = db.getAllStockpiles();

if (sharedBuildings.length === 0) {
  db.addBuilding('mainhouse', 1000, 1000, 'MainHouse', null);
  sharedBuildings = db.getAllBuildings();
  console.log('Värld skapad: MainHouse placerad på (1000, 1000)');
}

if (!db.findUser('gamemaster')) {
  db.createUser('gamemaster', 'gamemaster');
  console.log('Användare "gamemaster" skapad');
}

wss.on('connection', (ws) => {
  let authed = false;
  let playerId = null;
  let username = null;

  ws.on('message', (raw) => {
    const msg = JSON.parse(raw);

    if (!authed) {
      if (msg.type === 'login') {
        username = msg.username?.trim();
        const password = msg.password?.trim();
        if (!username || !password) {
          ws.send(JSON.stringify({ type: 'login_fail', message: 'Fyll i båda fälten' }));
          return;
        }

        let user = db.findUser(username);
        if (user) {
          if (!db.verifyPassword(user, password)) {
            ws.send(JSON.stringify({ type: 'login_fail', message: 'Fel användarnamn eller lösenord' }));
            return;
          }
        } else {
          user = db.createUser(username, password);
        }

        authed = true;
        const id = nextId++;
        playerId = id;

        let spawn;
        if (username === 'gamemaster') {
          const hq = sharedBuildings.find(b => b.type === 'MainHouse');
          spawn = hq ? { x: hq.x, y: hq.y + 170 } : SPAWN_POSITIONS[0];
        } else {
          const spawnIdx = (id - 1) % SPAWN_POSITIONS.length;
          spawn = SPAWN_POSITIONS[spawnIdx];
        }
        sessionToUser[id] = user;

        players[id] = {
          id, ws, color: user.color || '#ff3333',
          x: spawn.x, y: spawn.y, ammo: 6, name: username
        };

        sharedBuildings = db.getAllBuildings();
        sharedStockpiles = db.getAllStockpiles();

        ws.send(JSON.stringify({
          type: 'init',
          id,
          x: spawn.x,
          y: spawn.y,
          color: players[id].color,
          players: Object.values(players).map(p => ({
            id: p.id, x: p.x, y: p.y, ammo: p.ammo, color: p.color, name: p.name
          })),
          buildings: sharedBuildings,
          stockpiles: sharedStockpiles
        }));

        broadcast({
          type: 'player_joined',
          id, x: spawn.x, y: spawn.y,
          color: players[id].color, name: username
        }, id);
      }
      return;
    }

    switch (msg.type) {
      case 'set_name':
        if (players[playerId]) players[playerId].name = msg.name;
        broadcast({ type: 'player_rename', id: playerId, name: msg.name }, playerId);
        break;
      case 'move':
        if (players[playerId]) {
          players[playerId].x = msg.x;
          players[playerId].y = msg.y;
          players[playerId].z = msg.z || 0;
          players[playerId].ammo = msg.ammo;
          broadcast({ type: 'player_move', id: playerId, x: msg.x, y: msg.y, z: msg.z || 0, ammo: msg.ammo }, playerId);
        }
        break;
      case 'build': {
        const buildingId = Math.random().toString(36).slice(2, 10);
        const owner = sessionToUser[playerId];
        db.addBuilding(buildingId, msg.x, msg.y, msg.buildingType, owner ? owner.id : null);
        sharedBuildings = db.getAllBuildings();
        broadcast({
          type: 'build', x: msg.x, y: msg.y, buildingType: msg.buildingType,
          owner: playerId, buildingId
        });
        break;
      }
      case 'destroy_building': {
        db.removeBuilding(msg.buildingId);
        sharedBuildings = db.getAllBuildings();
        broadcast({ type: 'building_destroyed', buildingId: msg.buildingId });
        break;
      }
      case 'place_stockpile': {
        const sId = Math.random().toString(36).slice(2, 10);
        db.addStockpile(sId, msg.x, msg.y);
        sharedStockpiles = db.getAllStockpiles();
        broadcast({ type: 'place_stockpile', x: msg.x, y: msg.y, id: sId });
        break;
      }
      case 'remove_stockpile': {
        db.removeStockpile(msg.stockpileId);
        sharedStockpiles = db.getAllStockpiles();
        broadcast({ type: 'stockpile_removed', stockpileId: msg.stockpileId });
        break;
      }
    }
  });

  ws.on('close', () => {
    if (playerId && players[playerId]) {
      delete players[playerId];
      delete sessionToUser[playerId];
      broadcast({ type: 'player_left', id: playerId });
    }
  });
});

function broadcast(data, excludeId) {
  const str = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      if (excludeId === undefined || client !== players[excludeId]?.ws) {
        client.send(str);
      }
    }
  });
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`RTS Server running on http://localhost:${PORT}`);
});
