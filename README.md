# Finite — Bridge Engineering Co.

Real-time 2D Finite Element Analysis (FEA) bridge engineering game built with React, TypeScript, Vite, and HTML5 Canvas.

**Live Demo:** https://ozlphrt.github.io/Finite/

## Two-Part Gameplay

- **Part A — Structural Engineering:** Design the most economical bridge (template, build material, roadway deck, and support points) that safely carries each contract's required fleet with real 2D FEA stress, deflection, and progressive collapse physics.
- **Part B — Bonus Brain Teaser:** Once a contract passes, push your bridge further by packing vehicles across `Solo`, `2×`, `3×`, … convoy tiers to clear as many vehicles as possible without exceeding your bridge's load capacity. Slower vehicles start ahead so faster vehicles catch up and overtake at midspan for collective pressure.

## Local Development

```bash
npm install
npm run dev      # Start local dev server
npm test         # Run Vitest unit & physics tests
npm run build    # Type-check and build production bundle into dist/
```

## Audio Credits

Vehicle and water splash recordings adapted from Wikimedia Commons:
- *Starting a car and driving.ogg* (Public Domain)
- *WWS CityBusMANSG220engine.ogg* (CC BY 4.0)
- *WWS Avant630loader.ogg* (CC BY 4.0)
- *Volvo Penta Motorljud.ogg* (CC BY 3.0)
- *WWS Firetruck.ogg* (CC BY 4.0)
- *Whelen.ogg* (CC0)
- *Bathtub water splashes.ogg* (Public Domain)
