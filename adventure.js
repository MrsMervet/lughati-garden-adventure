(() => {
  "use strict";

  const W = 1120;
  const H = 656;
  const TWO_PI = Math.PI * 2;
  const SPEED = 207;
  const palettes = {
    hub: ["#0a443d", "#146252", "#34876b", "#83bb85", "#e4c985", "#0a686c", "#f7d778"],
    library: ["#3c2348", "#673955", "#9a6268", "#d6987b", "#ebc79a", "#754855", "#ffcc68"],
    hospital: ["#143f66", "#186784", "#468da2", "#92c5bf", "#d9e7be", "#2d7487", "#a9f0ff"],
    garden: ["#284b2a", "#496e39", "#75a049", "#aad066", "#e4ca82", "#568547", "#f7da66"],
    workshop: ["#30244f", "#554078", "#775fa0", "#b398c8", "#deadd1", "#735286", "#ffd66f"],
    studio: ["#572d48", "#884a63", "#ad6c7c", "#dc9a92", "#f2cab0", "#ad6a79", "#ffe1a2"],
    final: ["#162d55", "#304c79", "#566eab", "#838cca", "#efd798", "#425e8a", "#ffe071"]
  };
  const colors = ["#ffc44d", "#8de8ed", "#a8ea75", "#d0adff", "#ffab8c", "#ffe060"];
  const roomPositions = new Map();
  const keyboard = {
    ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1],
    ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0]
  };
  let active = null;

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function random(seed) {
    let state = seed;
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  function ellipse(ctx, x, y, rx, ry, color, angle = 0) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, TWO_PI);
    ctx.fill();
  }

  function line(ctx, points, width, color) {
    ctx.beginPath();
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function outlined(ctx, points, fill, stroke, width = 2) {
    ctx.beginPath();
    points.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineJoin = "round";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function rounded(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function glint(ctx, x, y, size, color, phase) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(phase);
    outlined(ctx, [[0, -size], [size * .2, -size * .2], [size, 0], [size * .2, size * .2], [0, size], [-size * .2, size * .2], [-size, 0], [-size * .2, -size * .2]], color, color, .3);
    ctx.restore();
  }

  function stamp(ctx, text, x, y, size, color, align = "center", weight = 750) {
    ctx.font = `${weight} ${size}px Alexandria, Tahoma, sans-serif`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y);
  }

  function stagePositions(hub, count) {
    if (hub) return [[902, 465], [890, 192], [674, 142], [439, 142], [226, 192], [210, 465]];
    const layouts = {
      2: [[777, 280], [345, 286]],
      3: [[830, 320], [570, 185], [302, 320]],
      4: [[870, 380], [746, 212], [400, 212], [255, 380]]
    };
    return layouts[count];
  }

  function pondSolid(x, y) {
    return ((x - 555) / 145) ** 2 + ((y - 358) / 94) ** 2 < 1 && Math.abs(x - 555) > 20;
  }

  function passable(room, x, y) {
    return x > 62 && y > 106 && x < W - 62 && y < H - 62 && (!room.hub || !pondSolid(x, y));
  }

  function targetPath(room, from, to) {
    const count = Math.ceil(distance(from, to) / 15);
    if (Array.from({ length: count }, (_, i) => (i + 1) / count).every(t => passable(room, from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t))) return [to];
    if (!passable(room, to.x, to.y)) return [];
    const GRID = 26;
    const gridX = Math.round(to.x / GRID);
    const gridY = Math.round(to.y / GRID);
    const root = { x: Math.round(from.x / GRID), y: Math.round(from.y / GRID), previous: null, cost: 0 };
    const key = (x, y) => x + "/" + y;
    const open = [root];
    const best = new Map([[key(root.x, root.y), 0]]);
    const moves = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
    while (open.length) {
      open.sort((a, b) => (b.cost + Math.hypot(b.x - gridX, b.y - gridY)) - (a.cost + Math.hypot(a.x - gridX, a.y - gridY)));
      const current = open.pop();
      if (current.x === gridX && current.y === gridY) {
        const path = [to];
        let node = current;
        while (node.previous) {
          path.unshift({ x: node.x * GRID, y: node.y * GRID });
          node = node.previous;
        }
        return path;
      }
      for (const [dx, dy] of moves) {
        const x = current.x + dx;
        const y = current.y + dy;
        if (!passable(room, x * GRID, y * GRID) || !passable(room, (x - dx * .5) * GRID, (y - dy * .5) * GRID)) continue;
        const cost = current.cost + Math.hypot(dx, dy);
        const cell = key(x, y);
        if (best.has(cell) && best.get(cell) <= cost) continue;
        best.set(cell, cost);
        open.push({ x, y, previous: current, cost });
      }
    }
    return [];
  }

  function createTerrain(room) {
    const terrain = document.createElement("canvas");
    terrain.width = W * 1.5;
    terrain.height = H * 1.5;
    const ctx = terrain.getContext("2d");
    ctx.scale(1.5, 1.5);
    const [dark, ground, hill, _, sand] = room.palette;
    const rng = random(room.seed);
    const base = ctx.createLinearGradient(0, 0, W * .7, H);
    base.addColorStop(0, dark);
    base.addColorStop(.55, ground);
    base.addColorStop(1, hill);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, W, H);
    for (let index = 0; index < 23; index++) {
      const x = rng() * W;
      const y = rng() * H;
      ellipse(ctx, x, y, 28 + rng() * 94, 12 + rng() * 43, index % 2 ? "#fff3a908" : "#1323270e", rng() - .5);
    }
    if (room.hub || room.id === "garden") {
      for (let index = 0; index < 290; index++) {
        const x = rng() * W;
        const y = rng() * H;
        const tone = index % 4 === 0 ? "#ddef9e55" : "#112a3a42";
        line(ctx, [[x - 4, y + 3], [x - 3, y], [x, y + 5], [x + 3, y - 2]], 1.1, tone);
      }
    } else {
      for (let y = 75; y < H; y += 38) {
        for (let x = y % 2 ? 3 : 21; x < W; x += 70) {
          outlined(ctx, [[x, y], [x + 30, y + 17], [x, y + 34], [x - 30, y + 17]], "#ffffff05", "#ffeedc18", 1);
        }
      }
    }
    rounded(ctx, 25, 78, W - 50, H - 105, 45, "#ffffff00", "#fff3bb26");
    if (room.hub) {
      ellipse(ctx, 555, 360, 174, 111, "#133e3a75");
      ellipse(ctx, 555, 352, 164, 106, "#a4c787");
      ellipse(ctx, 555, 352, 151, 94, "#0d7f80");
      ellipse(ctx, 558, 349, 144, 84, "#238f98");
      const beach = [[557, 593], [555, 475], [556, 247], [535, 231]];
      line(ctx, beach, 32, "#392c2967");
      line(ctx, beach, 26, sand);
      line(ctx, [[555, 484], [665, 501], [900, 498]], 24, "#e4c985");
      line(ctx, [[555, 484], [441, 501], [214, 498]], 24, "#e4c985");
      line(ctx, [[536, 233], [372, 243], [229, 230]], 24, "#e4c985");
      line(ctx, [[539, 233], [726, 238], [888, 230]], 24, "#e4c985");
      line(ctx, [[546, 232], [453, 196], [440, 170]], 21, "#e4c985");
      line(ctx, [[561, 228], [648, 194], [677, 172]], 21, "#e4c985");
      for (let y = 276; y <= 431; y += 13) {
        rounded(ctx, 535, y, 41, 11, 3, y % 2 ? "#dda35e" : "#f0bd81", "#936340");
        ellipse(ctx, 540, y + 5, 1, 1, "#513b37");
        ellipse(ctx, 570, y + 5, 1, 1, "#513b37");
      }
    } else {
      const points = room.nodes.map(node => [node.x, node.y + 39]);
      points.push([565, 532]);
      for (const point of points.slice(0, -1)) {
        const track = [[565, 533], [565 + (point[0] - 565) * .48, 451], point];
        line(ctx, track, 38, "#1b163258");
        line(ctx, track, 30, "#fff5d540");
        line(ctx, track, 2, "#ffe5ae74");
      }
      ellipse(ctx, 565, 528, 80, 44, "#1c1a3777");
      ellipse(ctx, 565, 518, 73, 35, "#e9bc9d");
      ellipse(ctx, 565, 514, 62, 27, room.palette[1]);
    }
    for (const node of room.nodes) {
      ellipse(ctx, node.x, node.y + 32, 79, room.hub ? 36 : 48, "#1b234648");
      ellipse(ctx, node.x, node.y + 26, 70, room.hub ? 30 : 42, "#f9e8c0c2");
      ellipse(ctx, node.x, node.y + 24, 63, room.hub ? 24 : 35, "#223e4c");
      ellipse(ctx, node.x, node.y + 22, 58, room.hub ? 21 : 30, room.palette[2]);
    }
    return terrain;
  }

  function drawTree(ctx, x, y, scale, t, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ellipse(ctx, 8, 5, 36, 13, "#10213259");
    rounded(ctx, -5, -33, 10, 38, 2, "#603a48");
    const sway = 3.7 * Math.sin(t * 1.8 + x * .05);
    ellipse(ctx, sway, -39, 27, 28, "#154747");
    ellipse(ctx, sway - 13, -52, 20, 21, color[1]);
    ellipse(ctx, sway + 16, -51, 22, 23, color[2]);
    ellipse(ctx, sway + 4, -69, 24, 23, color[3]);
    ellipse(ctx, sway - 3, -75, 11, 6, "#fff8ad55");
    ellipse(ctx, sway + 17, -58, 5, 4, "#ffdb79b9");
    ellipse(ctx, sway - 11, -58, 4, 3, "#ffdb79b9");
    ctx.restore();
  }

  function drawProp(ctx, prop, room, t) {
    const { x, y, size } = prop;
    if (room.hub || room.id === "garden") {
      drawTree(ctx, x, y, size, t, room.palette);
      if ((x + y) % 4 > 2) glint(ctx, x + 12, y - 25, 4, "#fff7a9", t * .6);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    ellipse(ctx, 2, 3, 33, 10, "#1b193b66");
    if (room.id === "library") {
      rounded(ctx, -24, -52, 48, 54, 4, "#62373b", "#40283e");
      for (const shelfY of [-45, -23]) {
        rounded(ctx, -20, shelfY, 40, 17, 2, "#372841");
        for (let i = 0; i < 5; i++) rounded(ctx, -17 + i * 7.2, shelfY + 2 + (i % 2) * 3, 5, 14 - (i % 2) * 3, 1, colors[(i + prop.variant) % colors.length]);
      }
    } else if (room.id === "hospital") {
      rounded(ctx, -23, -43, 46, 46, 9, "#b5dfdf", "#62b7bb");
      rounded(ctx, -18, -39, 36, 29, 7, "#e7f6e3");
      line(ctx, [[-10, -24], [10, -24]], 5, "#ee738d");
      line(ctx, [[0, -33], [0, -15]], 5, "#ee738d");
    } else if (room.id === "workshop") {
      rounded(ctx, -19, -22, 38, 25, 5, "#564075");
      ctx.save();
      ctx.translate(0, -32);
      ctx.rotate(t * (prop.variant % 2 ? -.48 : .5));
      const teeth = [];
      for (let n = 0; n < 24; n++) {
        const r = n % 3 === 0 ? 25 : 19;
        teeth.push([r * Math.cos(n / 24 * TWO_PI), r * Math.sin(n / 24 * TWO_PI)]);
      }
      outlined(ctx, teeth, "#dfa6c5", "#503453", 2);
      ellipse(ctx, 0, 0, 9, 9, "#795294");
      ctx.restore();
    } else if (room.id === "studio") {
      line(ctx, [[-18, 0], [0, -46], [19, 0]], 7, "#724751");
      rounded(ctx, -22, -45, 44, 32, 4, "#ffe7cc", "#a66772");
      ellipse(ctx, -6, -29, 6, 4, "#dc8294", -.4);
      ellipse(ctx, 7, -23, 6, 4, "#78aaa1", -.1);
    } else {
      rounded(ctx, -5, -51, 10, 54, 3, "#e4c28b");
      outlined(ctx, [[2, -51], [32, -46], [24, -35], [31, -23], [2, -27]], "#f4ba5d", "#805d5c", 1.6);
      glint(ctx, -4, -55, 6, "#fff5a5", t);
    }
    ctx.restore();
  }

  function drawPortal(ctx, node, room, t, distanceToPlayer) {
    const open = node.open;
    const close = distanceToPlayer < 92;
    const gold = node.done ? "#aee79f" : node.color;
    const spin = t * 2 + node.index * .85;
    ctx.save();
    ctx.translate(node.x, node.y);
    if (open) {
      const aura = ctx.createRadialGradient(0, 10, 7, 0, 10, 65);
      aura.addColorStop(0, gold + "92");
      aura.addColorStop(1, gold + "00");
      ellipse(ctx, 0, 11, 71, 42, aura);
      ellipse(ctx, 0, 22, 62 + 3 * Math.sin(spin), 22, gold + "3c");
      for (let i = 0; i < 3; i++) {
        const a = spin + i * TWO_PI / 3;
        glint(ctx, Math.cos(a) * 49, 15 + Math.sin(a) * 14, 3.5, gold, a);
      }
    }
    if (room.hub) {
      const light = open ? gold : node.color + "89";
      rounded(ctx, -32, -48, 64, 67, 27, "#10283a", open ? "#ffeed0" : node.color + "77");
      rounded(ctx, -24, -41, 48, 61, 21, open ? "#274758" : "#173244", light);
      if (open) {
        const h = 6 + 2 * Math.sin(t * 3);
        glint(ctx, -5, -17, h + 6, gold, t * .4);
        glint(ctx, 8, -32 + Math.sin(t * 2) * 4, 4, "#fcffd9", 0);
      } else {
        rounded(ctx, -8, -14, 16, 14, 3, "#91a7af");
        ctx.strokeStyle = "#91a7af";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, -14, 5.5, Math.PI, 0);
        ctx.stroke();
      }
      rounded(ctx, -43, 12, 86, 10, 5, open ? "#f9e1a5" : node.color + "77");
      rounded(ctx, -48, 21, 96, 8, 4, "#1e414c");
    } else {
      const height = close && open ? 5 * Math.sin(t * 4) : 2 * Math.sin(t * 3);
      rounded(ctx, -31, -22, 62, 44, 9, "#172941", open ? gold : "#93a0b3");
      rounded(ctx, -23, -32 + height, 46, 27, 8, open ? gold : "#75869e", "#1e314e");
      rounded(ctx, -21, -7, 42, 22, 6, open ? "#9f763f" : "#526480");
      rounded(ctx, -8, -14, 16, 19, 5, "#20394a", open ? "#ffedb4" : "#a7a7c3");
      if (open) glint(ctx, 0, -21 + height, 5, "#fff6b8", 0);
    }
    if (close && open) {
      const bob = -72 + Math.sin(t * 5) * 4;
      outlined(ctx, [[-7, bob - 5], [7, bob - 5], [0, bob + 4]], "#fff3ba", "#133342", 1);
    }
    const width = room.hub ? (node.label.length > 18 ? 175 : 139) : 118;
    rounded(ctx, -width / 2, 42, width, 29, 13, open ? "#112f42f4" : "#163647e6", open ? gold : "#96aaa9");
    stamp(ctx, node.label, 0, 57, room.hub ? 13 : 15, "#fff6d9");
    ctx.restore();
  }

  function drawPlayer(ctx, room) {
    const p = room.player;
    const t = room.time;
    const stride = p.walking ? Math.sin(t * 16) : 0;
    const bounce = p.walking ? Math.abs(stride) * 3 : Math.sin(t * 3) * 1.2;
    ctx.save();
    ctx.translate(p.x, p.y);
    ellipse(ctx, 3, 3, 19, 9, "#10243b80");
    if (room.boost > 0) ellipse(ctx, 0, -9, 27 + Math.sin(t * 13) * 3, 19, "#ffdf7659");
    if (p.glow > 0) ellipse(ctx, 0, 0, 20 + p.glow * 20, 8 + p.glow * 9, "#ffdc7455");
    line(ctx, [[-8, -7], [-9, 2 + stride * 3]], 6.4, "#263246");
    line(ctx, [[8, -7], [9, 2 - stride * 3]], 6.4, "#263246");
    ctx.translate(0, -bounce);
    ctx.scale(p.facing, 1);
    line(ctx, [[-11, -27], [-16, -15 - stride * 4]], 7.5, "#f7ebd9");
    line(ctx, [[10, -27], [15, -18 + stride * 4]], 7.5, "#f8edd8");
    ellipse(ctx, 15, -16 + stride * 4, 3.7, 3.8, "#d68d5c");
    outlined(ctx, [[-11, -28], [11, -29], [13, -8], [6, -5], [-12, -7]], "#fff5df", "#603c3d", 1.4);
    outlined(ctx, [[-3, -27], [7, -27], [10, -9], [4, -7]], "#e8ddd7", "#e8ddd7", 1);
    line(ctx, [[-7, -24], [4, -22], [11, -18]], 4, "#43bda6");
    ellipse(ctx, 3, -41, 15, 15.5, "#c2784d");
    ellipse(ctx, 4, -42, 14, 13, "#e8a16b");
    ellipse(ctx, -1, -50, 14, 8, "#44303d", -.1);
    ellipse(ctx, 8, -50, 9, 5, "#50313c", -.3);
    ellipse(ctx, -10, -43, 4, 6, "#44303d");
    ellipse(ctx, 6, -41, 1.45, 2.1, "#422b33");
    ellipse(ctx, 12, -41, 1.45, 2.1, "#422b33");
    line(ctx, [[7, -36], [10, -35], [12, -36]], 1.4, "#934e46");
    ctx.restore();
  }

  function drawSeed(ctx, seed, t, accent) {
    const y = seed.y - 12 - Math.sin(t * 3 + seed.x * .13) * 5;
    ellipse(ctx, seed.x, seed.y + 2, 12, 4, "#10283778");
    ellipse(ctx, seed.x, y, 14, 13, accent + "33");
    const factor = .63 + .37 * Math.abs(Math.sin(t * 2 + seed.y));
    outlined(ctx, [[seed.x, y - 9], [seed.x + 7 * factor, y], [seed.x, y + 11], [seed.x - 7 * factor, y]], "#ffd378", "#fff0b6", 1.2);
    line(ctx, [[seed.x + 1, y - 6], [seed.x + 3 * factor, y], [seed.x, y + 6]], 1.2, "#9f794a");
    glint(ctx, seed.x - 10, y - 5, 2.6, "#fff3cc", t);
  }

  function drawWater(ctx, room) {
    if (!room.hub) return;
    const t = room.time;
    for (let i = 0; i < 13; i++) {
      const x = 429 + (i * 25 % 109) + (i % 2 ? 150 : 0);
      const y = 319 + (i * 27 % 71);
      const ox = Math.sin(i + t * 1.6) * 10;
      ctx.lineWidth = 1.7;
      ctx.strokeStyle = i % 2 ? "#a8ebc55e" : "#c8ffcb3d";
      ctx.beginPath();
      ctx.ellipse(x + ox, y, 10 + i % 6, 3.4, 0, .17, Math.PI * .83);
      ctx.stroke();
    }
    for (const [x, y] of [[446, 366], [658, 337], [657, 391], [488, 317]]) {
      ellipse(ctx, x, y, 10, 5, "#497d63", -.2);
      ellipse(ctx, x, y - 4, 4, 3, "#ffc7b7");
    }
  }

  function drawMiniMap(ctx, room) {
    if (!room.compact && room.height / room.camera.scale > H * .88) return;
    const x = 13;
    const y = 14;
    const w = 83;
    const h = 49;
    rounded(ctx, x, y, w, h, 9, "#0b243bcc", "#def7c198");
    for (const node of room.nodes) ellipse(ctx, x + w * node.x / W, y + h * node.y / H, 2.7, 2.7, node.open ? node.color : "#a4aca8");
    ellipse(ctx, x + w * room.player.x / W, y + h * room.player.y / H, 3.1, 3.1, "#fff7df");
  }

  function render(room) {
    const { ctx, width, height, camera, canvas, player, time } = room;
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.fillStyle = room.palette[0];
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.scale(camera.scale, camera.scale);
    ctx.translate(-camera.x, -camera.y);
    ctx.drawImage(room.terrain, 0, 0, W, H);
    drawWater(ctx, room);
    for (const seed of room.seeds) if (!seed.taken) drawSeed(ctx, seed, time, room.palette[6]);
    const drawables = [
      { y: player.y, draw: () => drawPlayer(ctx, room) },
      ...room.nodes.map(node => ({ y: node.y + 36, draw: () => drawPortal(ctx, node, room, time, distance(player, node)) })),
      ...room.props.map(prop => ({ y: prop.y, draw: () => drawProp(ctx, prop, room, time) }))
    ];
    drawables.sort((a, b) => a.y - b.y);
    drawables.forEach(item => item.draw());
    if (room.marker) {
      const p = room.marker;
      ellipse(ctx, p.x, p.y + 2, 9 + Math.sin(time * 8) * 2, 5, "#ffefac63");
    }
    for (const star of room.twinkles) {
      const x = star.x + Math.sin(time * 1.1 + star.phase) * 12;
      const y = star.y + Math.cos(time * 1.3 + star.phase) * 11;
      const size = 1 + Math.max(0, Math.sin(time * 2.2 + star.phase)) * 2.7;
      glint(ctx, x, y, size, "#fff2ad93", time * .7);
    }
    for (const p of room.particles) {
      ctx.globalAlpha = p.life;
      glint(ctx, p.x, p.y, p.size, p.color, time * p.turn);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    drawMiniMap(ctx, room);
  }

  function launchParticles(room, x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TWO_PI;
      const strength = 40 + Math.random() * 95;
      room.particles.push({ x, y, vx: Math.sin(a) * strength, vy: Math.cos(a) * strength, life: 1, size: 2 + Math.random() * 4, color, turn: 1 + Math.random() });
    }
  }

  function face(room, dx, dy, dt) {
    const p = room.player;
    const speed = Math.hypot(dx, dy);
    p.walking = speed > .01;
    if (!p.walking) return;
    if (Math.abs(dx) > .1) p.facing = dx > 0 ? 1 : -1;
    const pace = room.boost > 0 ? SPEED * 1.58 : SPEED;
    const x = p.x + dx / speed * pace * dt;
    const y = p.y + dy / speed * pace * dt;
    if (passable(room, x, p.y)) p.x = x;
    if (passable(room, p.x, y)) p.y = y;
  }

  function closest(room) {
    return room.nodes.reduce((best, node) => {
      const d = distance(room.player, node);
      return d < 81 && (!best || d < best.d) ? { d, node } : best;
    }, null)?.node || null;
  }

  function cameraStep(room, dt, jump = false) {
    const { camera, player } = room;
    const x = clamp(player.x - room.width / camera.scale * .53, 0, Math.max(0, W - room.width / camera.scale));
    const y = clamp(player.y - room.height / camera.scale * .56, 0, Math.max(0, H - room.height / camera.scale));
    camera.x += (x - camera.x) * (jump ? 1 : Math.min(1, dt * 6.6));
    camera.y += (y - camera.y) * (jump ? 1 : Math.min(1, dt * 6.6));
  }

  function notify(room, label, style = "") {
    const notice = room.screen.querySelector("[data-game-notice]");
    notice.textContent = label;
    notice.dataset.tone = style;
  }

  function step(room, dt) {
    room.time += room.motion ? dt : dt * .22;
    room.particles = room.particles.filter(p => p.life > 0);
    for (const p of room.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 180 * dt;
      p.life -= dt * 1.6;
    }
    if (room.paused || room.arriving) return;
    const player = room.player;
    room.boost = Math.max(0, room.boost - dt);
    room.trail = Math.max(0, room.trail - dt);
    player.glow = Math.max(0, player.glow - dt * 2.3);
    let dx = 0;
    let dy = 0;
    for (const key of room.inputs) {
      dx += keyboard[key][0];
      dy += keyboard[key][1];
    }
    if (dx || dy) {
      room.path = [];
      room.target = null;
      room.marker = null;
      face(room, dx, dy, dt);
    } else if (room.path.length) {
      const point = room.path[0];
      if (distance(player, point) < Math.max(7, SPEED * (room.boost > 0 ? 1.58 : 1) * dt + 1)) {
        room.path.shift();
        if (!room.path.length) {
          room.marker = null;
          player.walking = false;
        }
      } else {
        face(room, point.x - player.x, point.y - player.y, dt);
      }
    } else {
      player.walking = false;
    }
    if (room.motion && room.boost > 0 && player.walking && !room.trail) {
      launchParticles(room, player.x, player.y - 8, "#ffee9e", 2);
      room.trail = .057;
    }
    for (const seed of room.seeds) {
      if (!seed.taken && distance(seed, player) < (room.boost > 0 ? 55 : 28)) {
        seed.taken = true;
        player.glow = 1;
        launchParticles(room, seed.x, seed.y - 18, "#ffe28a", 16);
        room.options.onSeed(seed.id);
        notify(room, "✦ بذرة ضوء جديدة!", "gold");
      }
    }
    const near = closest(room);
    if (near !== room.near) {
      room.near = near;
      room.options.onNear(near);
    }
    if (room.target && !room.path.length) {
      const chosen = room.target;
      room.target = null;
      if (near === chosen) activate(room, chosen);
    }
    cameraStep(room, dt);
  }

  function activate(room, node) {
    if (room.paused || room.arriving) return;
    if (!node.open) {
      notify(room, room.hub ? "هذه البوابة مقفلة. أكمل المحطة السابقة." : "افتح الصندوق السابق أولًا.", "muted");
      room.options.onLocked?.();
      return;
    }
    room.arriving = true;
    room.inputs.clear();
    room.player.walking = false;
    launchParticles(room, node.x, node.y - 20, node.color, 34);
    room.screen.classList.add("portal-transition");
    room.options.onArrive(node);
    room.timer = window.setTimeout(() => room.options.onActivate(node), room.motion ? 360 : 50);
  }

  function go(room, node) {
    if (!node || room.paused || room.arriving) return;
    room.canvas.focus({ preventScroll: true });
    if (!node.open && closest(room) === node) {
      activate(room, node);
      return;
    }
    if (closest(room) === node) {
      activate(room, node);
      return;
    }
    const aim = { x: node.x, y: node.y + 36 };
    room.path = targetPath(room, room.player, aim);
    room.target = node;
    room.marker = aim;
    notify(room, "إلى " + node.label + "…");
  }

  function pointerPoint(room, event) {
    const rect = room.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / room.camera.scale + room.camera.x,
      y: (event.clientY - rect.top) / room.camera.scale + room.camera.y
    };
  }

  function resize(room) {
    const { canvas, camera } = room;
    room.width = canvas.clientWidth;
    room.height = canvas.clientHeight;
    room.compact = room.width < 620;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(room.width * dpr));
    canvas.height = Math.max(1, Math.round(room.height * dpr));
    camera.scale = room.compact ? Math.max(room.height / H, room.width / 500) : Math.max(room.width / W, room.height / H);
    cameraStep(room, 0, true);
    render(room);
  }

  function boost(room) {
    if (room.paused || room.arriving || room.boost > 0 || !room.options.onBoost()) return;
    room.boost = 1.7;
    room.player.glow = 1;
    launchParticles(room, room.player.x, room.player.y - 20, "#fff194", 22);
    notify(room, "✦ انطلق بدفعة الضوء!", "gold");
    room.canvas.focus({ preventScroll: true });
  }

  function start(options) {
    stop();
    const canvas = options.canvas;
    const screen = canvas.closest(".game-view");
    const hub = options.id === "hub";
    const nodes = options.nodes.map((node, index) => {
      const [x, y] = stagePositions(hub, options.nodes.length)[index];
      return { ...node, index, x, y, color: colors[hub ? index : options.themeIndex] };
    });
    const spawn = roomPositions.get(options.id) || { x: 556, y: 543 };
    const room = {
      id: options.id, options, hub, nodes, screen, canvas,
      ctx: canvas.getContext("2d"), palette: palettes[options.id],
      motion: !matchMedia("(prefers-reduced-motion: reduce)").matches, paused: !!options.paused, arriving: false,
      camera: { x: 0, y: 0, scale: 1 }, time: 0, previous: 0, frame: 0, particles: [], inputs: new Set(),
      target: null, path: [], marker: null, near: null, boost: 0, trail: 0,
      player: { x: spawn.x, y: spawn.y, facing: 1, walking: false, glow: 0 },
      seed: options.id.split("").reduce((total, char) => total * 9 + char.charCodeAt(0), 33)
    };
    const rng = random(room.seed);
    const pebblePositions = [[476, 542], [647, 548], [394, 463], [729, 462], [319, 385], [807, 382], [491, 245], [607, 246], [456, 195], [663, 213], [176, 301], [966, 299]];
    room.seeds = pebblePositions.filter(([x, y]) => passable(room, x, y)).map(([x, y], index) => ({
      id: options.id + "-" + index, x, y, taken: !!options.taken(options.id + "-" + index)
    }));
    room.props = [];
    for (let i = 0; i < 31; i++) {
      const edge = i % 5;
      const x = edge === 0 ? 43 + rng() * 72 : edge === 1 ? W - 42 - rng() * 73 : 60 + rng() * (W - 120);
      const y = edge < 2 ? 120 + rng() * 417 : edge === 2 ? 93 + rng() * 23 : edge === 3 ? 612 + rng() * 20 : 117 + rng() * 436;
      const point = { x, y };
      if (distance(point, spawn) < 125 || nodes.some(node => distance(point, node) < 110) || (hub && distance(point, { x: 555, y: 357 }) < 200)) continue;
      room.props.push({ x, y, size: .53 + rng() * .6, variant: i });
    }
    room.twinkles = Array.from({ length: 23 }, () => ({ x: rng() * W, y: 85 + rng() * (H - 130), phase: rng() * TWO_PI }));
    room.terrain = createTerrain(room);
    room.observer = new ResizeObserver(() => resize(room));
    room.observer.observe(canvas);
    room.events = new AbortController();
    const { signal } = room.events;
    active = room;
    canvas.addEventListener("pointerdown", event => {
      if (room.paused || room.arriving) return;
      canvas.focus({ preventScroll: true });
      const point = pointerPoint(room, event);
      const node = nodes.find(item => Math.abs(point.x - item.x) < 55 && point.y > item.y - 64 && point.y < item.y + 75);
      if (node) {
        go(room, node);
      } else {
        const { x, y } = point;
        const waypoint = { x: clamp(x, 63, W - 63), y: clamp(y, 107, H - 63) };
        if (passable(room, waypoint.x, waypoint.y)) {
          room.path = targetPath(room, room.player, waypoint);
          room.marker = waypoint;
          room.target = null;
        }
      }
    }, { signal });
    window.addEventListener("keydown", event => {
      if (room.paused || event.altKey || event.ctrlKey || event.metaKey || event.target.closest?.("input,textarea,dialog,[contenteditable],button,a")) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      if (keyboard[key]) {
        room.inputs.add(key);
        event.preventDefault();
      } else if (key === "Enter" || key === " ") {
        event.preventDefault();
        const near = closest(room);
        if (near) activate(room, near);
      } else if (key === "Shift" && !event.repeat) {
        boost(room);
      }
    }, { signal });
    window.addEventListener("keyup", event => {
      room.inputs.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
    }, { signal });
    window.addEventListener("blur", () => room.inputs.clear(), { signal });
    for (const pad of screen.querySelectorAll("[data-direction]")) {
      const key = pad.dataset.direction;
      pad.addEventListener("pointerdown", event => {
        if (room.paused) return;
        event.preventDefault();
        pad.setPointerCapture(event.pointerId);
        room.inputs.add(key);
        pad.classList.add("pressed");
      }, { signal });
      const release = () => {
        room.inputs.delete(key);
        pad.classList.remove("pressed");
      };
      pad.addEventListener("pointerup", release, { signal });
      pad.addEventListener("pointercancel", release, { signal });
      pad.addEventListener("lostpointercapture", release, { signal });
      pad.addEventListener("click", event => {
        if (!event.detail && !room.paused) {
          face(room, ...keyboard[key], .12);
          cameraStep(room, .1);
        }
      }, { signal });
    }
    if (document.fonts?.ready) void document.fonts.ready.then(() => {
      if (active === room) render(room);
    });
    resize(room);
    function loop(now) {
      const dt = clamp((now - (room.previous || now)) / 1000, 0, .032);
      room.previous = now;
      step(room, dt);
      render(room);
      room.frame = requestAnimationFrame(loop);
    }
    room.frame = requestAnimationFrame(loop);
    return room;
  }

  function stop() {
    if (!active) return;
    roomPositions.set(active.id, { x: active.player.x, y: active.player.y });
    active.events.abort();
    active.observer.disconnect();
    cancelAnimationFrame(active.frame);
    clearTimeout(active.timer);
    active = null;
  }

  function clearPositions() {
    stop();
    roomPositions.clear();
  }

  window.LughatiAdventure = {
    start, stop, clearPositions,
    go(id) {
      if (active) go(active, active.nodes.find(node => node.id === id));
    },
    boost() {
      if (active) boost(active);
    },
    use() {
      if (!active) return;
      const near = closest(active);
      if (near) activate(active, near);
      else notify(active, "اقترب من البوابة أو اتّبع دليل الطريق.");
    },
    steps(milliseconds) {
      if (!active) return;
      let remaining = Math.min(1500, milliseconds);
      while (remaining > 0) {
        const duration = Math.min(16, remaining);
        step(active, duration / 1000);
        remaining -= duration;
      }
      render(active);
    },
    snapshot() {
      if (!active) return null;
      const { player, camera, nodes, near, path, paused, seeds } = active;
      return {
        coordinates: "x right, y down, world bounds 1120x656",
        player: { x: Math.round(player.x), y: Math.round(player.y), moving: player.walking },
        camera: { x: Math.round(camera.x), y: Math.round(camera.y), zoom: Number(camera.scale.toFixed(2)) },
        gates: nodes.map(node => ({ id: node.id, x: node.x, y: node.y, open: node.open, done: node.done })),
        near: near?.id || null, path: path.length, paused, boosted: active.boost > 0,
        seedsRemaining: seeds.filter(seed => !seed.taken).length
      };
    }
  };
})();
