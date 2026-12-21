# Aufgabenbrett – Webapp für die WG

Technik: React + Vite, Daten in Supabase, Hosting über GitHub Pages.
Einrichtung:

1. Die Datenbank ist eingerichtet (Projekt `aufgabenbrett`), das Schema steht in `supabase.sql`.
2. Adresse und öffentlicher Schlüssel stehen in `.env.production`. Beide sind für den Browser gedacht. Den `service_role`-Key nie hier eintragen.
3. Repo → Settings → Pages → Source: "GitHub Actions".
4. Jeder Push auf `main` baut die Seite neu.

Lokal testen: `npm install` und `npm run dev` (dabei speichert die App nur im eigenen Browser).
