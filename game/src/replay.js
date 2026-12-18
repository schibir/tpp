
import { Random } from "./utils";
import { ITEM, TANK } from "./global";
import LocalStorage from "./local_storage";

/* eslint max-classes-per-file: ["error", 4] */
class RawBuffer {
    constructor() {
        this.currentOffset = 0;
        this.currentByte = 0;
        this.data = [];
        this.base64 = "qwertyuiopasdfghjklzxcvbnmQWERTYUIOPASDFGHJKLZXCVBNM1234567890*-";
    }
    saveByte() {
        console.assert(this.currentByte >= 0 && this.currentByte < 256);
        this.data.push(this.currentByte);
        this.currentByte = 0;
    }
    reset() {
        this.currentOffset = 0;
    }
    done() {
        if (this.currentOffset & 7) this.saveByte();
        const tail = this.data.length % 3 | 0;
        if (tail > 0) this.addBits(8, 0);
        if (tail === 1) this.addBits(8, 0);
        this.reset();
    }
    addUint16(val) {
        this.addBits(2 * 8, val);
    }
    addUint32(val) {
        this.addBits(4 * 8, val);
    }
    addBool(val) {
        this.addBits(1, val ? 1 : 0);
    }
    getUint16() {
        return this.getBits(2 * 8);
    }
    getUint32() {
        return this.getBits(4 * 8);
    }
    getBool() {
        return !!this.getBits(1);
    }
    addBits(bits, val) {
        console.assert(bits === 32 || (val < 1 << bits));
        const offsetInCurrentByte = this.currentOffset & 7;
        const padding = 8 - offsetInCurrentByte;
        this.currentByte |= ((val & 0xff) << offsetInCurrentByte) & 0xff;
        if (padding <= bits) this.saveByte();
        if (padding < bits) {
            this.currentOffset += padding;
            this.addBits(bits - padding, val >> padding);
            return;
        }
        this.currentOffset += bits;
    }
    getBits(bits) {
        const offsetInCurrentByte = this.currentOffset & 7;
        const padding = 8 - offsetInCurrentByte;
        const currentIndex = this.currentOffset >> 3;
        if (currentIndex >= this.data.length) return 0;
        const val = this.data[currentIndex] >> offsetInCurrentByte;
        if (padding >= bits) {
            this.currentOffset += bits;
            return val & ((1 << bits) - 1);
        }
        this.currentOffset += padding;
        return val | (this.getBits(bits - padding) << padding);
    }
    eof() {
        return (this.currentOffset >> 3) >= this.data.length;
    }
    toBase64() {
        let res = "";
        while (!this.eof()) {
            const elem = this.getBits(6);
            res += this.base64[elem];
        }
        this.reset();
        return res;
    }
    fromBase64(str) {
        for (let i = 0; i < str.length; i++) {
            const char = str[i];
            const index = this.base64.indexOf(char);
            this.addBits(6, index);
        }
        this.done();

        const base64 = this.toBase64();
        console.assert(str === base64);
    }
}

class PlayerStateElem {
    constructor(frame, value) {
        this.frame = frame;
        this.value = value;
    }
}

class PlayerState {
    constructor() {
        this.movements = [];
        this.shootes = [];
        this.movementsIndex = 0;
        this.shootesIndex = 0;
        this.lastState = 0;
    }
    checkPlayer(player, frame) {
        const state = (player.angle & 3) | (player.vel > 0.5 ? 4 : 0);
        if (state !== this.lastState) {
            this.movements.push(new PlayerStateElem(frame, state));
            this.lastState = state;
        }
        if (player.shoot) this.shootes.push(new PlayerStateElem(frame, player.shoot));
    }
    applyPlayer(player, frame) {
        if (this.movementsIndex < this.movements.length) {
            const movement = this.movements[this.movementsIndex];
            console.assert(movement.frame >= frame);
            if (movement.frame === frame) {
                player.pendingAngle = movement.value & 3;
                player.pendingVel = (movement.value & 4) ? player.velocity : 0;
                this.movementsIndex++;
            }
        }
        if (this.shootesIndex < this.shootes.length) {
            const shoot = this.shootes[this.shootesIndex];
            console.assert(shoot.frame >= frame);
            if (shoot.frame === frame) {
                player.pendingShoot = true;
                this.shootesIndex++;
            }
        }
    }
    static chooseRiceK(elements) {
        let bestK = 0;
        let bestBits = Infinity;
        for (let k = 0; k <= 15; k++) {
            let bits = 4;
            let last = 0;
            elements.forEach((elem) => {
                const delta = elem.frame - last;
                last = elem.frame;
                bits += (delta >>> k) + 1 + k;
            });
            if (bits < bestBits) {
                bestBits = bits;
                bestK = k;
            }
        }
        return bestK;
    }
    static writeRiceValue(buffer, value, k) {
        const q = value >>> k;
        for (let i = 0; i < q; i++) buffer.addBits(1, 1);
        buffer.addBits(1, 0);
        if (k) buffer.addBits(k, value & ((1 << k) - 1));
    }
    static readRiceValue(buffer, k) {
        let q = 0;
        while (buffer.getBits(1)) q++;
        const rem = k ? buffer.getBits(k) : 0;
        return q * (1 << k) + rem;
    }
    static saveArray(buffer, elements, valueBits) {
        buffer.addUint16(elements.length);
        if (elements.length === 0) return;
        const k = PlayerState.chooseRiceK(elements);
        buffer.addBits(4, k);
        let last = 0;
        elements.forEach((elem) => {
            PlayerState.writeRiceValue(buffer, elem.frame - last, k);
            last = elem.frame;
            if (valueBits) buffer.addBits(valueBits, elem.value);
        });
    }
    static loadArray(buffer, valueBits) {
        const elements = [];
        const length = buffer.getUint16();
        if (length === 0) return elements;
        const k = buffer.getBits(4);
        let last = 0;
        for (let i = 0; i < length; i++) {
            last += PlayerState.readRiceValue(buffer, k);
            const value = valueBits ? buffer.getBits(valueBits) : true;
            elements.push(new PlayerStateElem(last, value));
        }
        return elements;
    }
    toBuffer(buffer) {
        PlayerState.saveArray(buffer, this.movements, 3);
        PlayerState.saveArray(buffer, this.shootes, 0);
    }
    fromBuffer(buffer) {
        this.movements = PlayerState.loadArray(buffer, 3);
        this.shootes = PlayerState.loadArray(buffer, 0);
    }
}

export default class Replay {
    constructor(level, items = null, tanks = null) {
        this.players = {};
        this.leftItems = [];
        this.frameNumber = 0;
        this.playbackFrame = 0;
        this.playersState = {
            [TANK.TANK1]: new PlayerState(),
            [TANK.TANK2]: new PlayerState(),
        };

        if (!tanks) return;
        this.random_seed = Random.getSeed();
        this.level = level;

        // TankManager
        this.difficulty = tanks.difficulty;
        this.life = tanks.life;
        this.scores = tanks.scores;
        this.total_scores = tanks.total_scores;
        this.items = {
            [ITEM.FIREBALL]: tanks.items[ITEM.FIREBALL],
            [ITEM.SPEED]: tanks.items[ITEM.SPEED],
            [ITEM.STAR]: tanks.items[ITEM.STAR],
        };

        // Players
        tanks.objects.forEach((tank) => {
            if (tank.type <= TANK.TANK2) {
                this.players[tank.type] = {
                    weaponType: tank.weapon.type,
                    life: tank.life,
                    maxVelocity: tank.velocity > 2,
                };
            }
        });

        // Items
        items.objects.forEach((item) => {
            this.leftItems.push({
                type: item.type,
                cx: item.cx,
                cy: item.cy,
            });
        });
    }
    processPlayers(players) {
        players.forEach((pl) => {
            if (!pl) return;
            this.playersState[pl.type].checkPlayer(pl, this.frameNumber);
        });
        this.frameNumber++;
    }
    applyPlayers(players) {
        players.forEach((pl) => {
            if (!pl) return;
            this.playersState[pl.type].applyPlayer(pl, this.playbackFrame);
        });
        this.playbackFrame++;
        return this.playbackFrame < this.frameNumber;
    }
    saveHeader(buffer) {
        buffer.addUint32(this.random_seed);
        buffer.addBits(3, this.level);         // 0 - 5
        buffer.addBits(4, this.difficulty);    // 0 - 15
        buffer.addBits(4, this.life);          // 0 - inf, but 15 impossible
        buffer.addBits(9, this.scores);        // max scores for levelup = 400
        buffer.addUint16(this.total_scores);
        buffer.addUint16(this.frameNumber);
        buffer.addBool(this.items[ITEM.FIREBALL]);
        buffer.addBool(this.items[ITEM.SPEED]);
        buffer.addBool(this.items[ITEM.STAR]);
        buffer.addBool(this.players[TANK.TANK1]);
        buffer.addBool(this.players[TANK.TANK2]);
    }
    loadHeader(load) {
        this.random_seed = load.getUint32();
        this.level = load.getBits(3);
        this.difficulty = load.getBits(4);
        this.life = load.getBits(4);
        this.scores = load.getBits(9);
        this.total_scores = load.getUint16();
        this.frameNumber = load.getUint16();
        this.items = {
            [ITEM.FIREBALL]: load.getBool(),
            [ITEM.SPEED]: load.getBool(),
            [ITEM.STAR]: load.getBool(),
        };
        const pl1 = load.getBool();
        const pl2 = load.getBool();
        const playerTypes = [];
        if (pl1) playerTypes.push(TANK.TANK1);
        if (pl2) playerTypes.push(TANK.TANK2);
        return playerTypes;
    }
    saveLeftItems(buffer) {
        buffer.addBits(5, this.leftItems.length);   // max 32 left items
        this.leftItems.forEach((item) => {
            buffer.addBits(3, item.type);
            buffer.addBits(6, item.cx);
            buffer.addBits(5, item.cy);
        });
    }
    loadLeftItems(load) {
        const leftItems = load.getBits(5);
        for (let i = 0; i < leftItems; i++) {
            this.leftItems.push({
                type: load.getBits(3),
                cx: load.getBits(6),
                cy: load.getBits(5),
            });
        }
    }
    save(saveToClipboard) {
        const buffer = new RawBuffer();
        this.saveHeader(buffer);
        [TANK.TANK1, TANK.TANK2].forEach((type) => {
            const player = this.players[type];
            if (!player) return;
            buffer.addBits(3, player.weaponType);    // 0 - 7
            buffer.addBits(3, player.life);          // 1 - 6
            buffer.addBool(player.maxVelocity);
            this.playersState[type].toBuffer(buffer);
        });
        this.saveLeftItems(buffer);

        buffer.done();

        const base64 = `~${buffer.toBase64()}`;
        const key = "replay1";
        LocalStorage.saveReplay(key, base64);
        const replayRef = `${window.location.origin}${window.location.pathname}?mode=replay&base64=${base64}`;
        console.log(`Replay = ${replayRef}`);
        console.log(`Replay size = ${base64.length}`);

        if (saveToClipboard) {
            const type = "text/plain";
            const blob = new Blob([replayRef], { type });
            const data = [new ClipboardItem({ [type]: blob })];
            navigator.clipboard.write(data);
        }

        // test
        const loadReplay = LocalStorage.loadReplay(key);
        const load = new Replay();
        load.load(loadReplay);
        console.assert(load.random_seed === this.random_seed);
        console.assert(load.level === this.level);
        console.assert(load.difficulty === this.difficulty);
        console.assert(load.life === this.life);
        console.assert(load.scores === this.scores);
        console.assert(load.total_scores === this.total_scores);
        console.assert(load.frameNumber === this.frameNumber);
        console.assert(load.items[ITEM.FIREBALL] === this.items[ITEM.FIREBALL]);
        console.assert(load.items[ITEM.SPEED] === this.items[ITEM.SPEED]);
        console.assert(load.items[ITEM.STAR] === this.items[ITEM.STAR]);
        console.assert(!!load.players[TANK.TANK1] === !!this.players[TANK.TANK1]);
        console.assert(!!load.players[TANK.TANK2] === !!this.players[TANK.TANK2]);
        [TANK.TANK1, TANK.TANK2].forEach((type) => {
            if (!load.players[type]) return;
            console.assert(load.players[type].weaponType === this.players[type].weaponType);
            console.assert(load.players[type].life === this.players[type].life);
            console.assert(load.players[type].maxVelocity === this.players[type].maxVelocity);

            const loaded = load.playersState[type];
            const original = this.playersState[type];
            console.assert(loaded.movements.length === original.movements.length);
            console.assert(loaded.shootes.length === original.shootes.length);
            for (let i = 0; i < loaded.movements.length; i++) {
                console.assert(loaded.movements[i].frame === original.movements[i].frame);
                console.assert(loaded.movements[i].value === original.movements[i].value);
            }
            for (let i = 0; i < loaded.shootes.length; i++) {
                console.assert(loaded.shootes[i].frame === original.shootes[i].frame);
            }
        });
        console.assert(load.leftItems.length === this.leftItems.length);
        for (let i = 0; i < load.leftItems.length; i++) {
            console.assert(load.leftItems[i].type === this.leftItems[i].type);
            console.assert(load.leftItems[i].cx === this.leftItems[i].cx);
            console.assert(load.leftItems[i].cy === this.leftItems[i].cy);
        }
    }
    load(base64) {
        this.players = {};
        this.leftItems = [];
        this.playersState = {
            [TANK.TANK1]: new PlayerState(),
            [TANK.TANK2]: new PlayerState(),
        };
        this.playbackFrame = 0;

        console.assert(base64 && base64.charAt(0) === "~", "Unsupported replay format");
        const load = new RawBuffer();
        load.fromBase64(base64.slice(1));
        const playerTypes = this.loadHeader(load);
        playerTypes.forEach((type) => {
            this.players[type] = {
                weaponType: load.getBits(3),
                life: load.getBits(3),
                maxVelocity: load.getBool(),
            };
            this.playersState[type].fromBuffer(load);
        });
        this.loadLeftItems(load);
    }
}
