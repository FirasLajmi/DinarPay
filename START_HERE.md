# Start here (open the website on your PC)

1. Install Node.js LTS from https://nodejs.org (default options), then CLOSE and reopen PowerShell.
2. Extract this zip, open PowerShell inside the folder (the one that contains `package.json`):
   ```
   npm.cmd install
   ```
3. Open the file `.env.local` (Notepad or VS Code). It is already filled in. If the site later says "Invalid API key", replace the line `NEXT_PUBLIC_SUPABASE_ANON_KEY=` with the Publishable key from Supabase → Project Settings → API Keys.
Save the file. The file must be named exactly `.env.local` (not `.env.local.txt`). In File Explorer turn on View → Show → File name extensions to check.
4. Start the website:
   ```
   npm.cmd run dev
   ```
   Open http://localhost:3000 . If you change `.env.local`, stop with Ctrl+C and run it again.

If the site opens but shows no products or says "Invalid API key", the key line in `.env.local` is empty, has a space or quotes around it, or is the wrong key.

Never share the bot token, `INTERNAL_WEBHOOK_SECRET` or any `sb_secret_...` key. Read `DEVELOPER_GUIDE.md` for the full explanation, and `README.md` for features.
The Discord bot (`discord-bot` folder) is optional for website work: it has its own `.env` to fill.
