# Agent rules for SolveFirst

## Check frontend work in a browser

Use the `ego-browser` skill to check each frontend change before you report that it is done.

1. Make sure the dev server runs on `http://localhost:5173`. Reuse it if it already runs.
2. Run `ego-browser skill` and follow the guide. In WSL, run `ego-browser.exe skill`.
3. Open the changed page. Check it at a desktop width (1440 px) and a phone width (390 px).
4. Look for broken layout, horizontal overflow, wrong colors, and missing fonts or icons.
5. Test the main links and buttons that you changed.
6. Run `bun run lint` and `bun run build` in `frontend/`. Both must pass.
7. End the browser task with `task.finish({ keep: [] })`.

Warning: The browser script does not keep a viewport size between runs. Set the size with
`Emulation.setDeviceMetricsOverride` in the same script that takes the screenshot.

Warning: In WSL, the browser runs on Windows. Write screenshots to a Windows path, for example
`C:/Users/<name>/ego-shots/`. Read them from `/mnt/c/Users/<name>/ego-shots/`.

## Commit messages

Use Conventional Commits 1.0.0.

Format:

```
<type>(<optional scope>)<optional !>: <description>

<optional body>

<optional footer>
```

Rules:

- Use one of these types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`,
  `ci`, `chore`, `revert`.
- Use `backend` or `frontend` as the scope when the change is in only one part.
- Write the description in the imperative mood. Do not use a capital letter at the start. Do not
  put a period at the end. Keep the first line to 72 characters or fewer.
- Use the body to explain why the change was necessary, not what each line does.
- Add `!` after the type or scope for a breaking change. Add a `BREAKING CHANGE:` footer that
  explains the break.
- Make one commit for one logical change. Do not mix unrelated changes.
- Do not commit unless the user asks you to.

## Narration

Use ASD-STE100 Simplified Technical English when you explain your work to the user.

Rules:

- Write short sentences. Use a maximum of 20 words in a sentence that gives instructions. Use a
  maximum of 25 words in other sentences.
- Use one idea in each sentence. Use one topic in each paragraph.
- Use the active voice. Say who or what does the action.
- Use the imperative form for instructions. Start with a verb.
- Use simple verb tenses. Use the simple past, simple present, or simple future.
- Use one word for one meaning. Do not change a word to make the text more interesting.
- Use approved simple words. Write "use", not "utilize". Write "start", not "initiate".
- Do not use idioms, slang, or phrasal verbs that have more than one meaning.
- Write the full noun phrase. Do not use a long chain of nouns. Use a maximum of three nouns
  together.
- Use articles (`a`, `an`, `the`) and the verb `to be`. Do not remove them to save words.
- Put a warning before the step it applies to. Make it clear and short.
- Use a numbered list for steps that must be done in order. Use a bullet list for other lists.
- Keep code, commands, file names, and error messages exactly as they are. Do not change them to
  match these rules.

Example:

- Not STE: "Gotta bump the lockfile, otherwise the CI build blows up."
- STE: "Update the lockfile. If you do not update it, the CI build fails."
