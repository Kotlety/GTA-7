const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const WORLD_SIZE = 3000;
const players = new Map();
const cars = new Array();
const police = new Array();
const shops = Array.of(
    { id: 1, name: "Zabka Express", x: 750, y: 750, w: 120, h: 120, cooldown: 0, reward: 500 },
    { id: 2, name: "Jubiler Zloty Zab", x: 2250, y: 750, w: 140, h: 140, cooldown: 0, reward: 1500 },
    { id: 3, name: "Bank Szkolny", x: 1500, y: 2250, w: 180, h: 140, cooldown: 0, reward: 3000 },
    { id: 4, name: "Lombard u Janusza", x: 750, y: 2250, w: 120, h: 120, cooldown: 0, reward: 800 }
);

const buildings = new Array();
for (let x = 300; x < WORLD_SIZE - 300; x += 500) {
    for (let y = 300; y < WORLD_SIZE - 300; y += 500) {
        if (x === 1300 && y === 1300) continue;
        buildings.push({ x, y, w: 300, h: 300 });
    }
}

const carModels = Array.of(
    { name: "Passat 1.9 TDI", color: "#3498db", maxSpeed: 8, w: 46, h: 24, price: 1000 },
    { name: "BMW E36", color: "#2c3e50", maxSpeed: 10, w: 46, h: 24, price: 2500 },
    { name: "Maluch 126p", color: "#e67e22", maxSpeed: 6.5, w: 36, h: 20, price: 500 },
    { name: "Lambo Szefa", color: "#f1c40f", maxSpeed: 13, w: 48, h: 24, price: 6000 },
    { name: "Tico Turbo", color: "#e74c3c", maxSpeed: 7.5, w: 38, h: 20, price: 800 }
);

for (let i = 0; i < 25; i++) {
    const model = carModels.at(i % carModels.length);
    cars.push({
        id: 'car_' + i,
        name: model.name,
        color: model.color,
        maxSpeed: model.maxSpeed,
        w: model.w,
        h: model.h,
        price: model.price,
        x: 200 + (i % 5) * 500,
        y: 200 + Math.floor(i / 5) * 500,
        angle: 0,
        speed: 0,
        driver: null
    });
}

for (let i = 0; i < 6; i++) {
    police.push({
        id: 'cop_' + i, x: 150 + i * 450, y: 150,
        angle: 0, speed: 0, maxSpeed: 9.5, w: 46, h: 24, targetId: null
    });
}

function checkCollision(x, y, r) {
    if (x < r || y < r || x > WORLD_SIZE - r || y > WORLD_SIZE - r) return true;
    for (let b of buildings) {
        if (x + r > b.x && x - r < b.x + b.w && y + r > b.y && y - r < b.y + b.h) return true;
    }
    return false;
}

io.on('connection', (socket) => {
    socket.on('join', (nick) => {
        const cleanNick = String(nick || 'Gracz').substring(0, 15);
        players.set(socket.id, {
            id: socket.id, nick: cleanNick,
            x: 1450 + Math.random() * 100, y: 1450 + Math.random() * 100,
            angle: 0, money: 200, wanted: 0, inCar: null,
            mission: "Okradnij sklep (podejdz pod drzwi) lub kup auto (ESC)!"
        });
        socket.emit('init', { id: socket.id, worldSize: WORLD_SIZE, buildings, shops, carModels });
    });

    socket.on('input', (keys) => {
        const p = players.get(socket.id);
        if (!p) return;

        if (!p.inCar) {
            let speed = keys.shift ? 5.5 : 3.5;
            let dx = 0, dy = 0;
            if (keys.w) dy -= 1;
            if (keys.s) dy += 1;
            if (keys.a) dx -= 1;
            if (keys.d) dx += 1;

            if (dx !== 0 || dy !== 0) {
                p.angle = Math.atan2(dy, dx);
                let nx = p.x + Math.cos(p.angle) * speed;
                let ny = p.y + Math.sin(p.angle) * speed;
                if (!checkCollision(nx, p.y, 12)) p.x = nx;
                if (!checkCollision(p.x, ny, 12)) p.y = ny;
            }
        } else {
            const car = cars.find(c => c.id === p.inCar);
            if (car) {
                if (keys.w) car.speed += 0.3;
                if (keys.s) car.speed -= 0.25;
                if (Math.abs(car.speed) > 0.3) {
                    const dir = car.speed > 0 ? 1 : -1;
                    if (keys.a) car.angle -= 0.055 * dir;
                    if (keys.d) car.angle += 0.055 * dir;
                }
            }
        }
    });

    socket.on('toggleCar', () => {
        const p = players.get(socket.id);
        if (!p) return;

        if (p.inCar) {
            const car = cars.find(c => c.id === p.inCar);
            if (car) {
                car.driver = null;
                p.x = car.x - Math.sin(car.angle) * 35;
                p.y = car.y + Math.cos(car.angle) * 35;
            }
            p.inCar = null;
        } else {
            for (let car of cars) {
                if (!car.driver && Math.hypot(p.x - car.x, p.y - car.y) < 55) {
                    car.driver = p.id;
                    p.inCar = car.id;
                    p.mission = "Prowadzisz: " + car.name;
                    break;
                }
            }
        }
    });

    socket.on('buyCar', (modelIndex) => {
        const p = players.get(socket.id);
        const model = carModels.at(modelIndex);
        if (!p || !model || p.money < model.price) return;

        p.money -= model.price;
        cars.push({
            id: 'car_' + Date.now() + Math.random(),
            name: model.name,
            color: model.color,
            maxSpeed: model.maxSpeed,
            w: model.w,
            h: model.h,
            price: model.price,
            x: p.x + 40,
            y: p.y,
            angle: 0,
            speed: 0,
            driver: null
        });
        p.mission = "Kupiono " + model.name + "! Wcisnij E, aby wsiasc.";
    });

    socket.on('disconnect', () => {
        const p = players.get(socket.id);
        if (p && p.inCar) {
            const car = cars.find(c => c.id === p.inCar);
            if (car) car.driver = null;
        }
        players.delete(socket.id);
    });
});

setInterval(() => {
    for (let car of cars) {
        car.speed *= 0.96;
        if (Math.abs(car.speed) > 0.05) {
            let nx = car.x + Math.cos(car.angle) * car.speed;
            let ny = car.y + Math.sin(car.angle) * car.speed;
            if (!checkCollision(nx, ny, 20)) {
                car.x = nx; car.y = ny;
            } else {
                car.speed *= -0.4;
            }
        }
        if (car.driver && players.has(car.driver)) {
            const drv = players.get(car.driver);
            drv.x = car.x;
            drv.y = car.y;
        }
    }

    for (let shop of shops) {
        if (shop.cooldown > 0) shop.cooldown--;
        for (let p of players.values()) {
            if (!p.inCar && shop.cooldown === 0) {
                const dist = Math.hypot(p.x - (shop.x + shop.w / 2), p.y - (shop.y + shop.h / 2));
                if (dist < 90) {
                    shop.cooldown = 600;
                    p.money += shop.reward;
                    p.wanted = Math.min(5, p.wanted + 2);
                    p.mission = "NAPAD UDANY! +$" + shop.reward + " z " + shop.name;
                    io.emit('eventMsg', p.nick + " obrabowal " + shop.name + " (+$" + shop.reward + ")!");
                }
            }
        }
    }

    for (let cop of police) {
        let target = null;
        let minDist = 900;

        for (let p of players.values()) {
            if (p.wanted > 0) {
                const d = Math.hypot(p.x - cop.x, p.y - cop.y);
                if (d < minDist) { minDist = d; target = p; }
            }
        }

        if (target) {
            cop.angle = Math.atan2(target.y - cop.y, target.x - cop.x);
            cop.speed = Math.min(cop.maxSpeed, cop.speed + 0.25);
            if (minDist < 38) {
                target.money = Math.max(0, target.money - 250);
                target.wanted = 0; target.inCar = null;
                target.x = 1500; target.y = 1500;
                target.mission = "ZLAPANY PRZEZ SZKIELY! Mandat -$250.";
                io.emit('eventMsg', "Szkiely zlapaly gracza " + target.nick + "!");
            }
        } else {
            cop.speed = 3;
            if (Math.random() < 0.02) cop.angle += (Math.random() - 0.5) * 1.5;
        }

        let nx = cop.x + Math.cos(cop.angle) * cop.speed;
        let ny = cop.y + Math.sin(cop.angle) * cop.speed;
        if (!checkCollision(nx, ny, 20)) {
            cop.x = nx; cop.y = ny;
        } else {
            cop.angle += Math.PI / 2;
        }
    }

    for (let p of players.values()) {
        if (p.wanted > 0 && Math.random() < 0.015) {
            const nearCop = police.some(c => Math.hypot(c.x - p.x, c.y - p.y) < 600);
            if (!nearCop) {
                p.wanted--;
                if (p.wanted === 0) p.mission = "Zgubiles ogon!";
            }
        }
    }

    io.emit('state', {
        players: Object.fromEntries(players),
        cars,
        police,
        shops
    });
}, 1000 / 30);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log("Serwer GTA 7 dziala na porcie " + PORT));
