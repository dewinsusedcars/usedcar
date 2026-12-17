# DEWINS Used Cars

The [public showroom](https://dewinsusedcars.github.io/usedcar/) is published from `main` on GitHub Pages. It reads the committed `catalog.json`. The inventory admin runs on the local Node.js server and saves edits to a local catalog.

## Reset the local admin password

In the checkout you use for inventory management, stop the server with `Ctrl+C` if it is running. From that checkout, use PowerShell 7 to set a password of at least 10 characters and restart the server.

```powershell
Read-Host 'New admin password' -MaskInput | node server.mjs --reset-admin
node server.mjs
```

Sign in to the [local admin](http://127.0.0.1:4187/admin.html) with the new password. The reset updates the ignored `.admin-config.json` file. Keep your existing checkout to retain its local inventory and photos.
