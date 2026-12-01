# Who Gets the AI Work? — source

- `core.js`: the simulation (structural equations, allocation rules, designs). Every number on the page comes from here.
- `page.html`: the page template; the build step replaces `/*__CORE__*/` with `core.js`.
- `check.js`: prints every design's estimate at the defaults. Run `node check.js` after any change to `core.js`.

Build (PowerShell, from this folder):

    $p = Get-Content page.html -Raw; $c = Get-Content core.js -Raw
    $p.Replace('/*__CORE__*/', $c) | Set-Content ..\index.html -Encoding utf8

The firm, its employees and its figures are fictional. Adapted from a teaching simulator developed with Ahmmad Brown and Amie Ninh.
