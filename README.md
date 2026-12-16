<img src="brand/blockfly-logo.png" width="180" alt="">

# Blockfly

A fruit fly's brain that reacts to Bitcoin blocks. Live at [blockfly.org](https://blockfly.org).

When a block is mined it falls toward the fly. The cells that watch for approaching shadows start firing, the signal spreads through the brain, and if the giant fibers fire, a living fly would jump.

The brain is the wiring of one male fruit fly: 165,122 neurons and 6.2 million connections, traced from electron microscope images. It runs in your browser as a leaky integrate-and-fire model. Nothing is trained, and there is no server behind it except the one sending the files.

## Run it

    python3 tools/serve.py

Then open http://localhost:5340. There is no build step.

## What's where

- `public/brain.js` loads the brain and steps it
- `public/worker.js` the experiments: a falling block, a smell, a poke, a payment that tastes like sugar
- `public/fly.js`, `public/post.js` drawing
- `public/blocks.js` live blocks and payments from mempool.space
- `public/fly.bin.gz` the brain, 12 MB
- `tools/` packing, drawing the fibers, the logo, and playing old blocks to the fly

To see which of the last 1,000 blocks would have hit it:

    mkdir -p build
    python3 tools/blocks.py build/blocks.json
    node tools/life.mjs build/blocks.json

Mostly the empty ones. They are too small to see coming. How size and speed follow from a block is our rule, the reaction is the model's.

## Worth knowing

Which neurons are connected comes from the data. The path a fiber takes on screen does not, we draw it. The model leaves out connections weaker than five synapses, and everything about a real fly that isn't wiring. The brain is not stored on Bitcoin.

## Support

It's a hobby project. If you like it:

- BTC `bc1qct3crws32kwc270far8m94q480zfye0sc7u55n`
- SOL `BPs59kZaEEVzEKwhz49E9i7LpLmL5fEJhCM6u2Y2pUaf`
- Token: [BLOCKFLY on Etchy](https://etchy.fun/rune/5daYhGE25BxjSxWqHhvhUWDLKKEzLJbWht8mxndETCH), `5daYhGE25BxjSxWqHhvhUWDLKKEzLJbWht8mxndETCH`. About 1% of every trade goes to the BTC address.

## License

Code is MIT. The brain data (`public/fly.bin.gz`, `public/strands.bin.gz`) is adapted from the [Male CNS Connectome v1.0](https://male-cns.janelia.org/) by FlyEM at Janelia, the University of Cambridge, the MRC Laboratory of Molecular Biology and Google Research, and stays under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Neuron model after Shiu et al., Nature 2024. Which cells taste sugar is from [Tastekin et al.](https://www.biorxiv.org/content/10.1101/2025.08.25.671814v2.full) three.js is MIT.
