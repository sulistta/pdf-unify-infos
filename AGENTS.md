# Repository Guidelines

## Project Structure & Module Organization

This repository is a small Next.js App Router project. Application code lives in `app/`, with route files such as `app/page.tsx`, shared layout setup in `app/layout.tsx`, and global styles in `app/globals.css`. Static assets belong in `public/`. Project configuration is kept at the root in files like `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, and `postcss.config.mjs`.

There is no dedicated `src/` or `tests/` directory yet. If the app grows, keep route-specific UI close to its route and place reusable components in a clear top-level folder such as `components/`.

## Build, Test, and Development Commands

- `npm run dev`: start the local development server on `http://localhost:3000`.
- `npm run build`: create a production build.
- `npm run start`: run the production build locally.
- `npm run lint`: run ESLint with the Next.js and TypeScript rules configured for this project.

`bun` is also present via `bun.lock`, but keep examples and automation consistent with `npm` unless the repository standard changes.

## Coding Style & Naming Conventions

Use TypeScript with strict typing enabled. Follow the existing style:

- 2-space indentation
- double quotes in TS/TSX files
- PascalCase for React components
- camelCase for variables and functions
- Next.js route filenames in lowercase, framework-defined names like `page.tsx` and `layout.tsx`

Prefer small server components by default, and only add `"use client"` where interactivity requires it. Use the `@/*` path alias from `tsconfig.json` for root-based imports when it improves clarity.

## Testing Guidelines

No test runner is configured yet. For now, linting is the minimum verification step before a change is submitted. If you add non-trivial logic, include tests with the feature and document the command introduced to run them, using names like `ComponentName.test.tsx` or `feature.test.ts`.

## Commit & Pull Request Guidelines

Git history is not available in this workspace, so no repository-specific commit pattern could be verified. Use short, imperative commit messages with a clear scope, for example: `feat: add PDF upload form` or `fix: guard empty state`.

Pull requests should include a concise summary, verification steps (`npm run lint`, manual UI checks), and screenshots for visible UI changes. Link the related issue when one exists.
