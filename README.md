# Christmas Brawl (prototype)

Top-down arena brawler demo. Vite + TypeScript + three.js.

Play it: https://capable-cocada.netlify.app (phone, held sideways, or computer)

```
npm install
npm run dev      # play at http://localhost:5173 (/?champion=tank for the Tank, /?assets for the animation viewer)
npm run dev:phone  # also reachable from a phone on the same Wi-Fi, at the Network URL it prints
npm test         # unit tests (vitest)
npm run balance  # bot duels: who wins with the values in src/data/champions.ts
npm run inspect-assets   # regenerate docs/assets.md from ./assets_raw + docs/assets-notes.md
```

`assets_raw/` holds the original packs and is git-ignored. Only the files the
game uses live in `public/assets/`. Asset licenses: KayKit (CC0, Kay Lousberg),
Kenney Particle Pack (CC0).
