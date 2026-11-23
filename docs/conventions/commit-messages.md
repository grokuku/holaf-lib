# Convention — messages de commit (hook `commit-msg`)

**Statut :** en vigueur dans Docky et holaf-lib
**Dossier :** `holaf-lib/docs/conventions/`
**Public :** tout contributeur (humain ou agent) qui commite dans un dépôt de l'écosystème
**Date :** 2026

---

## Pourquoi

Dans ces dépôts, les messages étaient régulièrement creux — parfois
**mensongers**. Constats réels :

| Message | Réalité du commit |
|---|---|
| `update codex` | 24 fichiers, +775/−406, aucun corps |
| `chore: no changes to commit` | +127 lignes |
| `chore: no changes detected` | ×2, l'un ajoutait 2 `SKILL.md` |
| `Update 5 files across 5 dirs` | auto-généré, aucune information |
| `Update agent: 2 changes` | auto-généré, aucune information |

Conséquences : impossible de savoir ce que contient un commit, de faire une
review utile, ou de `git bisect` — chaque étape du bisect pointe vers un
« update » générique.

Le hook `commit-msg` refuse ces messages **avant** que le commit soit créé.

## Installation (par dépôt, une fois)

```bash
mkdir -p .githooks
cp -a <source>/.githooks/commit-msg .githooks/commit-msg
chmod +x .githooks/commit-msg
git config core.hooksPath .githooks
```

`core.hooksPath` pointe sur le dossier **versionné** `.githooks/` : le hook suit
le dépôt (contrairement à `.git/hooks/`, non versionné). Il est actif pour ce
clone uniquement — un nouveau clone doit relancer `git config core.hooksPath
.githooks`.

Vérification :

```bash
git config --get core.hooksPath   # → .githooks
```

## Règles appliquées

1. **Formules creuses → refus** (insensible à la casse, espaces normalisés) :
   `wip`, `temp`, `test`, `fix`, `changes`, `updates`, `misc changes`,
   `update codex`, `update files`, `no changes to commit`, `no changes
   detected`, `nothing to commit`, `save`, `chore: no changes …`…
2. **Messages auto-générés → refus** : `Update 5 files across 5 dirs`,
   `Update agent: 2 changes`, `3 files changed`, `auto-generated`…
3. **Préfixe conventionnel** `feat|fix|docs|style|refactor|perf|test|build|ci|
   chore|revert`, suivi d'un `(scope)` optionnel et de `:` : la description
   doit faire **≥ 15 caractères significatifs** (sauf si un corps explicatif
   l'accompagne).
4. **Sans préfixe conventionnel** : il faut un **corps** explicatif, ou un
   sujet **auto-suffisant (≥ 40 caractères)**, et un sujet ≥ 15 caractères.
5. **Exceptions jamais bloquées** : `Merge …`, `Revert …`, `fixup!`, `squash!`,
   `amend!`, `Initial commit`, et **tout commit vide** (`--allow-empty`).

Le hook est **informatif** : il affiche la raison du refus et un exemple de
message correct.

### Exemples

```text
✅ fix(api): corriger le timeout de 30 s sur les appels Docker
✅ feat(inventory): exposer le chemin source des stacks
✅ Corrige le timeout Docker          (accepté car un corps suit)
✅ Update docker manager to close the shared client   (sujet ≥ 40 car.)
❌ update codex
❌ chore: no changes to commit
❌ Update 5 files across 5 dirs
❌ fix: typo                          (description trop courte, pas de corps)
```

## Contournement volontaire

Le hook n'est pas une prison : `git commit --no-verify` (ou `-n`) le saute.

À réserver aux cas légitimes : merge, revert, commit vide volontaire, ou
urgence. Si un message mérite d'être court, il mérite un corps d'une ligne —
c'est plus utile que `--no-verify`.

## Vérifier le hook

Un script de test autonome (22 cas, dépôt jetable dans `/tmp`) est fourni
avec la session d'installation ; il ne commite **rien** dans les dépôts réels.
Cas couverts : formules creuses, messages auto-générés, sujet trop court,
préfixe conventionnel, corps obligatoire, merge/revert/fixup/squash, commit
vide, `--no-verify`.

## Fichiers

| Dépôt | Hook | Activation |
|---|---|---|
| Docky | `.githooks/commit-msg` | `core.hooksPath = .githooks` |
| holaf-lib | `.githooks/commit-msg` | `core.hooksPath = .githooks` |

Les deux copies sont identiques. Toute évolution doit être appliquée aux deux
(les dépôts sont indépendants, il n'y a volontairement pas de symlink : un hook
qui pointe hors du dépôt casse dès qu'on clone ailleurs).
