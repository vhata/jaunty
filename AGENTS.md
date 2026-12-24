# Working on Jaunty

Read [the missed flight test](docs/DESIGN.md) and [the local guide](docs/DEVELOPMENT.md).
Keep the site usable from a single route on a phone. Use fictional records
in examples, tests and screenshots. Never request travel service passwords.

- Make reversible implementation choices and explain significant ones in
  the design note. Keep open product questions separate from decisions.
- Check [TODO.md](TODO.md) for related work. Record independent follow-ups
  there as you find them, then continue the current task. Keep fixes and
  verification needed for the current task with that task.
- Preserve imported evidence across edits. Derive every total from the same
  confirmed flights. Cover changes with tests and reproduce bugs before fixing.
- Use a separate worktree for each concurrent writer. Commit each coherent
  change as soon as its checks pass, unless asked to defer commits. Include
  its tests and documentation. Keep related edits together and explain
  decisions in the commit message so each checkpoint is useful on its own.
- Run `npm run check`. For browser changes also run `npm run e2e` and inspect
  the affected screenshots. Keep testing headless and isolated.
- Have another agent review each writer's changes and verify fixes.
  Report findings, checks and gaps. Leave final review, landing, publishing,
  spending and destructive actions to the owner unless explicitly authorized.
