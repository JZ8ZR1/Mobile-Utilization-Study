# UtilTrack — Mobile Utilization Study App

A mobile-first web application for performing utilization and time studies on a phone or tablet.

## Features

- **One-Tap Stop Timing**: Start a study and tap **TRIGGER STOP** to immediately capture the stop timestamp and start a live stop duration timer.
- **Fast Reason Selection**: Pick from preloaded industrial/operations stop reasons (Mechanical / Jam, Material Wait, Changeover / Setup, Quality / Rework, Operator Break, Maintenance, No Demand / Idle, Other) or add your own custom reasons.
- **Live Utilization & Task Summaries**: Real-time utilization percentage, running vs. stop time, stop count, and per-reason breakdown (count, total duration, average duration, % of stop time, % of study time).
- **Excel Export (`.xlsx`)**: Export any active or completed study to a multi-sheet Excel workbook:
  - **Summary** sheet with study metadata, overall utilization metrics, and a per-task/reason summary table with totals.
  - **Stop Log** sheet with every recorded stop, timestamps, durations, and notes.
- **Offline-Friendly Persistence**: Active studies, past studies, and custom reasons are saved automatically in `localStorage`.

## Hosting on GitHub Pages (for Phones)

This project is configured for static export (`output: "export"`) and includes a GitHub Actions workflow at `.github/workflows/deploy-pages.yml` that deploys automatically with no external tokens.

1. Push this repository to GitHub (if you haven't created a repository yet, click the **Create repo** pill).
2. In your GitHub repository, go to **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Push to `main` (or run the **Deploy to GitHub Pages** workflow manually from the **Actions** tab).
5. Open the published HTTPS URL on your phone:
   - **iPhone (Safari)**: Tap **Share** → **Add to Home Screen**.
   - **Android (Chrome)**: Tap **Install app** or **Add to Home screen**.

## Running Locally

```bash
npm install
npm run dev
```

Open the local URL printed by Next.js in your browser or on your phone.
