# Table of Contents
- [Playground 1](#playground-1)
  - [Task 1](#task-1--introduce-es-modules)
  - [Task 2](#task-2--correct-the-application-behavior)
  - [Task 3](#task-3--make-failures-explicit)
  - [Task 4](#task-4--refactor-asynchronous-control-flow)
  - [Task 5](#task-5--remove-remaining-code-smells)
- [Playground 2](#playground-2)
  - [Task 1](#task-1--establish-the-build)
  - [Task 2](#task-2--migrate-to-typescript)
  - [Task 3](#task-3--add-static-analysis-and-formatting)
  - [Task 4](#task-4--provide-a-consistent-command-interface)
  - [Task 5](#task-5--enforce-quality-before-integration)
- [Playground 3](#playground-3)
  - [Task 1](#task-1--establish-the-react-application)
  - [Task 2](#task-2--design-the-component-tree)
  - [Task 3](#task-3--model-state-and-interaction)
  - [Task 4](#task-4--load-and-represent-remote-data)
  - [Task 5](#task-5--add-client-side-routing-and-verify-the-migration)
- [Playground 4](#playground-4)
  - [Task 1](#task-1--set-up-the-api-workspace)
  - [Task 2](#task-2--move-the-wikipedia-call-behind-a-bff)
  - [Task 3](#task-3--design-the-comments-api)
  - [Task 4](#task-4--one-error-format-for-everything)
  - [Task 5](#task-5--cors-and-the-api-contract)
- [Playground 5](#playground-5)
  - [Task 1](#task-1--add-postgresql-to-the-stack)
  - [Task 2](#task-2--model-bears-and-comments-and-write-the-first-migration)
  - [Task 3](#task-3--introduce-a-repository-layer)
  - [Task 4](#task-4--pagination-filtering-and-one-measured-index)
  - [Task 5](#task-5--transactions-and-the-lost-update)
- [Playground 6](#playground-6)
  - [Task 1](#task-1--users-and-password-storage)
  - [Task 2](#task-2--login-and-session-with-a-written-decision)
  - [Task 3](#task-3--authorisation-for-comments)
  - [Task 4](#task-4--harden-the-api)
- [Playground 7](#playground-7)
  - [Task 1](#task-1--http-caching-with-etags)
  - [Task 2](#task-2--server-side-cache-for-the-upstream)
  - [Task 3](#task-3--live-comments-with-server-sent-events)
  - [Task 4](#task-4--background-jobs-with-a-postgresql-queue)
  - [Task 5](#task-5--idempotency-end-to-end)

# Playground 1

## Task 1 – Introduce ES modules
### How does an ES module differ from a classic script with respect to scope, strict mode, loading, and bindings? Explain why the module boundaries you chose make the application easier to maintain.

#### Classic Script
- puts everything in global scope
- for strict mode a 'use strict' is necessary
  - strict mode -> security rules which indicate silent errors, implicit global variables, etc.
- block the parser
- copy values

#### ES modules
- ECMAScript modules: standard for modularizing JavaScript code
- have their own scope
  - nothing is exposed unless it is explicitly exported
- strict mode is enabled by default
- load asynchronously and respect dependency graphs via 'import'
- use 'live bindings', meaning imports always reflect the current exported
  - when one module exports a function, that another module imports, the connection is "live", which means that the import is not a "snapshot", its a reference to the exported value

#### Maintainability Improvements (ES modules)
- each module has one clear responsibility
- no accidental global variables
- isolated modules
  - easier to test
  - easier to refactor or change rendering/data logic without touching unrelated paths
- dependency graph is clear and explicit (import/export)

## Task 2 – Correct the application behavior

### Describe event propagation (capturing, target, and bubbling). Where could event delegation be useful in this application, and what trade-off would it introduce?

#### Event Propagation
Event propagation describes how an event flows through the DOM tree. It consists of three phases:
1. **Capturing Phase**: The event starts from the root of the DOM tree and travels down to the target element. During this phase, event listeners registered for the capturing phase can intercept the event before it reaches the target (indicated via capture: true in .addEventListener(...)).
2. **Target Phase**: The event reaches the target element, and any event listeners registered on the target element are executed.
3. **Bubbling Phase**: After the target phase, the event bubbles back up through the DOM tree back to the root. This phase is mostly used in this application (default for .addEventListener(...))

#### Event Propagation – Visualize
1. **Capturing Phase**: Parent → Child / Top down
2. **Target Phase**: Child / directly on the target element
3. **Bubbling Phase**: Child → Parent / Bottom up

#### Event Delegation
Event delegation describes, that a listener is not attached to each element itself, but to a common parent, which captures all events in the **Bubbling Phase**.
This is especially useful for dynamic elements (because you do not want to place a listener on each dynamic element) and therefore for the **'more_bears'** section in our application, as bears are dynamically created depending on the API response.

#### Event Delegation – Trade Offs
  - handling of events is more complex, because it is not implicitly clear which element triggered the event
  - when you have deeply nested DOM trees, it could be difficult to determine where the event is captured (to which parent it is delegated)

## Task 3 – Make failures explicit

### How do synchronous exceptions and rejected promises travel through this application? Explain where errors should be caught and why catching every error at its source can make failures harder to diagnose.

#### Application Flow
In this application, we have following exception flow (bears.ts):
- ``initializeBearsApi()`` calls ``fetchBearData()``
- ``fetchBearData()`` creates a promise
- this promise may be rejected (corrupt JSON, network error, API down, etc.)
- promise goes as 'rejected promise' back to ``initializeBearsApi()``
- ``initializeBearsApi()`` catches error, prints it to the console and returns mock data, which displays placeholder images (as an excuse) and information that the API is down

```mermaid
flowchart LR
    A[fetchBearData] -->|rejected| B[initializeBearsApi]
    B -->|catch Error| C[return errorData]
```

Addition: Task 5 –  when `fetchWikipediaAPI()` fails, it returns a rejected promise to the function that called it, for example `fetchBearWikitext()`.
`fetchBearWikitext()` then (due to `await`) passes the rejected promises further above to `initializeBearsApi()`, which then throws an error 
and is caught in the `try/catch` block of `initializeBearsApi()`. Here, the error is logged and handled (by returning placeholder errorData).
Generally, when a promise is rejected, it throws an error at the point where it was awaited (same as if you would write `throw new Error(...)`, which can be caught in a `try/catch` block.

#### Catching errors
When each error is caught at its source, it can make failures harder to diagnose, because the error may be coming from:
- network
- API
- JSON parsing
- Regex
- Logic
- etc.

This also makes debugging very hard & time-consuming.
For example, when each layer returns some fallback data, it is not clear where the error originated from, and the error may be lost in the process.
When doing this too often, the application always looks like it is working, but consists of invisible errors, which are hidden from the user.

It is better practice to catch errors at a higher level, where the error can be displayed/logged and replaced with fallback data.
Synchronous exceptions: try/catch blocks, when try block fails, then catch block is executed
Rejected promises: when something fails, Promise.reject() is called, which is returned to the caller (higher level), which can then either handle the exception or pass it further up the call stack.

## Task 4 – Refactor asynchronous control flow

### Explain the relationship between async/await, promises, the microtask queue, and the browser event loop. Also explain why an arrow function is not always an interchangeable replacement for a regular function, particularly regarding this.

#### Promise
A promise represents a value that will be available later. Basically, it just defines that at some time a value will be there.
When it is resolved or rejected, the callbacks (``.then()``, ``.catch()``) do not run immediately – they are placed into the **microtask queue**.
Promise callbacks always run **AFTER** the current synchronous code, but before any regular events.

#### Async/Await
Syntactic addition for promises. ``await`` schedules the continuation (``.then()``, ``.catch()``) as a microtask.
```javascript
const result = await fetch(url)
// is the same as
fetch(url).then(response => {})
```

#### Microtask Queue
The microtask queue is a high-priority queue used for promise callbacks and async/await continuations.
The execution within the browser follows this order:

1. Run all synchronous code
2. Run all microtasks (Promises, async/await)
3. Render updates
4. Run macrotasks (setTimeout, setInterval, I/O, events)

#### Browser Event Loop
The event loop coordinates the call stack, microtask queue, macrotask queue, rendering.
It ensures that JavaScript appears as asynchronous, even though it is single-threaded.

#### Arrow Functions vs Regular Functions
A big difference between arrow functions and regular functions comes down to the ``this`` keyword.
For a **Regular Function** the ``this`` keyword refers to the surround lexical scope.
```javascript
button.addEventListener('click', function () {
    this.classList.add('active'); // this = button
});

```
For an **Arrow Function** the ``this`` keyword is lexically bound to the surrounding context where the arrow function was defined.
```javascript
button.addEventListener('click', () => {
    this.classList.add('active'); // this ≠ button
});
```

For example, when async code resumes, and the value of ``this`` is used and it refers to the wrong context (due to arrow/regular function),
it could be difficult to debug.
This happens, as the error appears asychronously and the stack trace points to the microtask continuation and not the original call.

Another difference is that **Arrow Functions** do not have own ``arguments``.
```javascript
// Regular
function log() {
    console.log(arguments);
}
// Arrow
const log = () => {
  console.log(arguments); // ReferenceError
};
```

## Task 5 – Remove remaining code smells

### Select one of your refactorings and explain how JavaScript scope, closures, references, or prototypes caused the original risk. State how you verified that your refactoring preserved behavior.

#### Bear API
The original implementation consisted of a single function that both fetched and parsed data, which violated the Single Responsibility Principle. It was therefore split up into several smaller functions, each handling one concern.
Another refactoring extracted the placeholder error data into a separate module, in order to separate data from logic.
The `fetch()` logic was also refactored, since it was duplicated across two places. It was extracted into a shared function that takes `params as an argument.

```javascript
// Example Duplicated Code

// Before
const fetchBearData = async () => {
  // Fetching bear data
  const params = {
    // ... 
  };
  // ...
  const response = await fetch(url);
  const data = await response.json();
  // ...
};

const fetchImageUrl = async (fileName) => {
  // ...
  const imageParams = {
    // ...
  };
  // ...
  try {
    const response = await fetch(url);
    const data = await response.json();
    // ...
  } catch (error) {
    // ...
  }
}

// After
// shared function
async function fetchWikipediaApi(params) {
  const url = BASE_URL + "?" + new URLSearchParams(params).toString();
  const response = await fetch(url);
  return await response.json();
}

```

```javascript
// Example Single Responsibility Principle
// Before
export function initializeSearch() {
  // search highlights
  // remove highlights
  // get search key
  // ...
    function highlightSearchKey(node) {
      // ... highlight nodes
    }
  // ...
}

// After
export function initializeSearch() {
  // ...
  removeHighlights()
  // ...
  document.querySelectorAll('article').forEach(article => highlightNode(article, regex));
}

function removeHighlights() {}
function highlightNode(node, regex) {}
```


#### Search
The Single Responsibility Principle was violated here as well, so the relevant logic was extracted into a separate method.
Directly iterating over `node.childNodes` created a risk, since `node.childNodes` is a live snapshot of the current state rather than a fixed copy.
Within the same function, nodes were being manipulated and new nodes were potentially added (when highlighting text), changing `node.childNodes` during iteration, which could lead to unexpected behavior or bugs.
To prevent this, a copy of `node.childNodes` was created before iterating, ensuring that the iteration ran over a static snapshot of the nodes instead.

```javascript
// iterating over live snapshot (unexpected behavior possible)
node.childNodes.forEach(highlightSearchKey);

// iterating over static snapshot
Array.from(node.childNodes).forEach(child => highlightNode(child, regex));
```


#### Comments
Only refactoring regarding consistency took place.

#### Bears List
Another risk was found here. Previously, each bear was created and added to the DOM separately.
As a result, each bear triggered a reparsing and rerendering of all previously inserted bears (the HTML was completely rebuilt on each iteration).
This negatively impacts the overall performance (with each new bear, all old bears also need to be recreated) → O(n²) complexity
Therefore, the full HTML is now built at once using `map`and `join`and after that written to `innerHTML` to trigger one single DOM update. (one instead of n DOM updates with n bears)

```javascript
// each iteration triggers rerendering of all previously inserted bears
bears.forEach(bear => {
        moreBears.innerHTML += `
            <div class="bear">
                <img src="${bear.image}" alt="${bear.name}" style="width:200px; height:auto;">
                <p><b>${bear.name}</b> (${bear.binomial})</p>
                <p>Range: ${bear.range}</p>
            </div>
        `;
    });

// build full html at once and then write to innerHTML to trigger one single DOM update
const html = bears.map(bear => `
        <div class="bear">
            <img src="${bear.image}" alt="${bear.name}" style="width:200px; height:auto;">
            <p><b>${bear.name}</b> (${bear.binomial})</p>
            <p>Range: ${bear.range}</p>
        </div>
    `).join("")

moreBears.innerHTML = html;
```

# Playground 2

## Task 1 – Establish the build

### Distinguish source, build, distribution, and deployment. What does your build tool do in development and in a production build, and why is the lockfile important for reproducibility?

#### Source, Build, Distribution & Deployment
- **Source**
  - Code written in `/src` folder. Often ES modules and often not directly runnable in browsers as they are.
- **Build**
  - Process of transforming the source code into a runnable format. Modules are bundled together, transpiled to older JavaScript versions, minified, etc.
- **Distribution**
  - Output of the **build** process. Often stored in `/dist` folder. Contains static, ready-to-go files (HTML, CSS, JS). 
    They are always generated from the source code and never manually edited.
- **Deployment**
  - Process of pushing the **distribution** files to a server or hosting platform, where end users have the ability to access them.

#### Build Tool – Vite

- **Development**
  - Started with `npx vite`
  - Vite serves source files using ES module imports in the browser, only transforming code on the fly when requested.
  - Server starts almost instantly – no full bundling is done.
  - Changes are seen via **Hot Module Replacement** (full page reload not needed)
  - Priority lies in speed and debugging
  
- **Production**
  - Started with `npx vite build`
  - Vite bundles all modules together, removes unused code (tree-shaking), minifies the output and adds content hashes to filenames (purpose of caching).
  - Priority lies in producing the smallest, fastest-loading and production-ready files.

#### Importance of `package-lock.json`
`package.json` usually specifies version ranges (for example `^2.1.0`, which means `2.1.0` or newer, but only minor and patch versions, not `3.0.0` or newer).
`package.json` possible version prefixes:
- `^` – only minor and patch versions
- `~` – only patch versions
- `>` or `>=` or `<` or `<=` – any version greater or smaller than the specified one
- `=` – exact version
- `*` or `x` – any version (also `4.x` possible)
- `-` – any version in a specified range
- `||` – OR relationship (one of the specified versions must be satisfied)

`package-lock.json` defines the exact resolved versions of every dependency in the full dependency tree. By running `npm ci` anywhere, it is guaranteed that the exact same `node_modules` are produced.
Without the use of a lockfile, in different environments (local, server, other developer, etc.) different setups may consist of different versions as `package.json` only specifies a range.
This could potentially lead to bugs or unexpected behavior.
This is the reason why `package-lock.json` is important for reproducibility and therefore commited to the repository.


## Task 2 – Migrate to TypeScript

### TypeScript uses structural typing and erases types during compilation. Explain both concepts and why a compile-time type alone cannot guarantee the shape of a Wikipedia API response at runtime.

#### Structural Typing
TypeScript checks types based on their structure rather than their name. If a value has all
required properties with the correct types, it is considered to be of that type, regardless of
how it was declared or where it came from.
In contrast, nominal typing (Java, C#) requires a class to explicitly declare that it implements or extends a type.

#### Type Erasure
Types only exist at compile time. When TypeScript is translated to JavaScript, the compiler removes all annotations, interfaces and generics completely.

#### Why a compile-time type alone cannot guarantee the shape of a Wikipedia API response
The compiler only knows the source code, not what `fetch` returns at runtime. 

#### Before (Generic Implementation – no type checking)
`response.json()` returns `Promise<any>`. In the generic implementation, the result is cast
`as T`:

```typescript
return (await response.json()) as T;
```

This is only an assertion to the compiler, which trusts it without checking, because it has no access to the runtime data. Due to type erasure, `T` does not even exist at runtime, so no
check could happen there anyway. If Wikipedia sends something different (a missing property, a changed format, an error object), the code still compiles but fails at runtime, e.g. with `Cannot read properties of
undefined`. The type only describes what we expect, not what actually arrives.

Therefore, data from external sources must be checked at runtime (e.g. with type guards or
a schema library) before it is treated as **typed**.

#### After (Type Guard Implementation – type checking)
The shape of the API response is checked at runtime via `isWikitextResponse()` and `isImageInfoResponse()`. If the check fails, an error is thrown and the promise is rejected. This ensures that the code only continues with valid data, even if Wikipedia changes its API or returns an unexpected response.

## Task 3 – Add static analysis and formatting

### What different problems do a linter, a formatter, and the TypeScript compiler detect? Give one concrete example for each from this project.

#### Linter
A linter detects risky or inconsistent code patterns that are still valid TypeScript. Example from this project: in `parseBear`, the check `if (!name || !binomial || !image)` compiles, but the rule `strict-boolean-expressions` (part of `standard-with-typescript`) reports the implicit check on a `string | undefined`. It also hides a subtle behavior: an empty string is treated as a missing value.

#### Formatter
A formatter only detects deviations in layout, never in behavior. Example from this project: the code was indented with 4 spaces, but the prescribed Prettier config uses `tabWidth: 2`. Prettier reports `Delete ····` on nearly every line and would also replace `"` with `'` because of `singleQuote: true`. The program behaves exactly the same before and after formatting.

#### TypeScript Compiler
The compiler detects type errors, meaning values that are used in a way their types do not allow. Example from this project: `fetchImageUrl` was declared to return `Promise<ImageInfoResponse>`. However, it returns a URL, which is a `string`. The compiler reports that `string` is not assignable to `ImageInfoResponse` (correct return type: `Promise<string>`). Similarly, `nameField.value` fails because `querySelector` returns `Element | null`, and `Element` has no property `value`.

## Task 4 – Provide a consistent command interface

### Why are stable, composable commands such as these useful as an interface for developers and CI? Explain idempotence and identify which of your scripts should be idempotent.

#### Why stable, composable scripts matter

npm scripts provide a **uniform, tool-agnostic interface**. Developers and CI both run the exact same command (`npm run build`, `npm run lint`, …), regardless of what's running underneath (Vite, Webpack, ESLint, Prettier).

- **Abstraction**
  - callers don't need to know the underlying tool or flags; tooling can change without changing the interface.
- **Composability**
  - scripts chain easily, e.g. `npm run lint && npm run format:check && npm run build`, or as discrete CI pipeline steps.
- **Consistency**
  - local dev and CI run identical checks, eliminating "works on my machine" gaps.
- **Reliable exit codes**
  - since `build`, `lint`, and `format:check` exit non-zero on failure, CI can gate merges/deploys automatically without parsing output text.

#### Idempotence

An operation is **idempotent** if running it multiple times with the same input produces the same end state as running it once — repeated calls don't cause additional side effects.

#### Which scripts should be idempotent?

| Script         | Idempotent? | Why                                                                                                        |
|----------------|-------------|------------------------------------------------------------------------------------------------------------|
| `build`        | Yes         | Same source → same `dist` output every time; no accumulating artifacts.                                    |
| `lint`         | Yes         | Read-only check, no side effects.                                                                          |
| `format:check` | Yes         | Read-only check, no side effects.                                                                          |
| `format`       | Yes         | Formats to a fixed rule set; re-running on already-formatted code changes nothing (reaches a fixed point). |
| `lint:fix`     | ~️           | Ideally idempotent, but if rules conflict with each other it can be non-idempotent.                        |
| `dev`          | /           | Long-running process, no defined "end state" to compare.                                                   |

**Key point:** Idempotence matters most for CI — a build/check step that varies between runs (due to accumulated state or execution order) makes pipelines unreliable. `npm run build` should produce the exact same output on a fresh CI runner as it does after multiple prior runs.

## Task 5 – Enforce quality before integration

### Compare a local pre-commit hook with a CI quality gate. Why is CI still necessary when hooks are configured, and why should CI use non-mutating checks rather than automatically rewriting source files?

#### Pre-commit Hook vs. CI

- **Scope:** 
  - hook checks only staged files; CI checks the whole branch/PR
- **Behavior:** 
  - hook auto-fixes (`--fix`, `--write`); CI only reports pass/fail, changes nothing
- **Bypassable:** 
  - hook can be skipped with `--no-verify`; CI cannot
- **Environment:** 
  - hook runs locally (variable); CI runs on a fixed, reproducible machine

#### Why CI is still necessary despite the hook

- Hooks can be bypassed (`git commit --no-verify`)
- If `npm install` never ran, the hook doesn't even exist
- Merges/squashes on GitHub never pass through a local hook
- Old commits from before the hook existed are unchecked
- CI is the only central, enforceable checkpoint (branch protection)

#### Why CI should be non-mutating (no auto-fixes via `--fix` or `--write`)

- CI should verify, not modify — otherwise checked code no longer matches the committed code
- Auto-fixes in CI would need to be committed back — unclear who, when, how
- Results must be locally reproducible; auto-fixes would blur that
- Write access for CI (to push fixes) is an unnecessary security risk

# Playground 3

## Task 1 – Establish the React application

### Contrast imperative DOM updates with React's declarative model. What happens during React's render, reconciliation, and commit phases, and why should code outside React not modify DOM nodes owned by the React root? If you chose not to use React, answer the same questions in the context of your chosen framework.

#### Imperative vs. Declarative Model

- **Imperative**
  - step by step instructions on how to manipulate the DOM
    - e.g. `document.createElement`, `appendChild`, `setAttribute`, etc
  - current state of DOM needs to tracked by yourself
- **Declarative**
  - for a given state, you describe what the UI should look like
  - when state is changed, React automatically updates the DOM to match the new state

#### React Phases

- **Render**
  - React calls components and gets back a tree of React elements (virtual DOM)
  - components are pure functions of props and state, so they can be called multiple times without side effects
- **Reconciliation**
  - technically part of the **Render** phase
  - React diffs the new virtual DOM against the previous one to determine what has changed
  - same type at the same positions results in an update in place
  - different type means unmount and remount
  - React uses keys to identify elements in lists and optimize updates
- **Commit**
  - React applies the changes to the real DOM (cannot be interrupted)
  - React also calls lifecycle methods (e.g. `useEffect`) and cleans up unmounted components

#### Why should code outside React not modify DOM nodes owned by the React root?

- React never re-reads the DOM. It assumes the DOM still matches what it last committed.
- If you change React-managed nodes, React's internal tree and the real DOM diverge:
  - Updates may silently do nothing, e.g. when React updates a text node you already replaced with a `<mark>`.
  - Updates may throw errors like `removeChild`/`insertBefore` "not a child of this node".
  - Your changes get overwritten or lost when React re-creates the node.
- Legitimate ways to touch the DOM:
  - Use refs and effects for elements React doesn't render.
  - Keep manual code in separate containers outside the root.

## Task 2 – Design the component tree

### Explain how component boundaries and typed props act as contracts. What makes a key stable, why does React need keys during reconciliation, and why is an array index unsuitable when list entries can change order?

#### Component boundaries and typed props as contracts

- Props are a component's interface: typed input in, JSX out.
- `BearCard({ bear }: { bear: Bear })` means "give me a full `Bear`, I render it." TypeScript rejects anything else at compile time.
- Caller and component stay decoupled, so internals can change while the props stay the same.
- Pure rendering keeps the contract honest: same props, same output.

#### Why React needs keys during reconciliation and what makes a key stable

- During reconciliation React diffs the old and new tree and updates only what changed.
- Without keys it compares list items by position, so one insert at the front makes every item look changed.
- A key gives each item an identity, so React can keep, move, create or remove the right one.
- **What makes a key stable?**
  - Unique among siblings.
  - Tied to the data, not the position (`bear.binomial`, a comment `id`).
  - Unchanged between renders, never generated inside `.map` (`Math.random()` remounts everything).

#### Why an index is unsuitable

- The index is a position, not an identity: after reordering, inserting or removing, the same index points to a different item.
- React then reuses the wrong component, so state, input values and focus stay at the position instead of following the item.
- Only acceptable for static lists that are never reordered or changed.

## Task 3 – Model state and interaction

### Distinguish props, stored state, and derived values. Explain why direct mutation can produce incorrect React behavior and when lifting state is preferable to introducing context.

#### Props, state, derived values

- **Props:** input from the parent, read-only for the child.
- **State:** data the component owns and that changes over time (`useState`); a change triggers a re-render.
- **Derived values:** computed from props or state during render, never stored (`comments.length`, `visible ? 'Hide' : 'Show'`).
- Rule: if it can be calculated from existing props or state, derive it. Storing it duplicates the truth and lets copies drift apart.

####  Why direct mutation breaks React

- React detects changes by comparing references; `comments.push(x)` keeps the same array reference, so React sees no change and may skip the re-render.
- Mutating state or props also breaks memoization (`memo`, dependency arrays) and can change data that other components still hold.
  - Memoization – storing result of a function, so when it is called again with the same input, the stored result is returned instead of recalculating it
- Always create a new value: `setComments((prev) => [...prev, newComment])`.

#### Lift state or use context

- **Lift state** to the closest common parent when a few nearby components share it (`term` in `App` for search and its readers).
  - Data flow stays explicit and easy to trace through props.
- **Use context** when many components at different depths need the same value and passing props through each level (prop drilling) becomes noisy, e.g. theme or current user.
  - Trade-offs: dependencies become implicit, and every consumer re-renders when the value changes.
- Default to lifting; add context only when the prop chain gets long.

## Task 4 – Load and represent remote data

### Why is fetching data a synchronization with an external system rather than part of pure rendering? Explain how cleanup or cancellation prevents race conditions when a component unmounts or a request becomes irrelevant.

#### Why fetching is synchronization with an external system, not pure rendering

- **Rendering must be pure:** same props/state in, same JSX out. No side effects, no dependence on anything outside the component.
- **A network request is a side effect:** it talks to the outside world (Wikipedia API), takes time, can fail, and its result is not determined by props/state.
- **Effects exist for this:** `useEffect` synchronizes React state with a system React does not control (network, timers, DOM APIs, subscriptions).
- **Doing it during render would break things:**
  - Render can run multiple times (StrictMode, re-renders), so the request would fire repeatedly.
  - Calling `setState` during render causes loops.
- **Pattern:** render describes the UI for the current state, the effect fetches and writes the result into state, and the next render shows it.

#### How cleanup / cancellation prevents race conditions

- **The problem:** requests are asynchronous and responses can arrive in a different order than they were sent.
  - Request A (old) and request B (new) are in flight, A is slower and arrives last, so it overwrites B's newer result with stale data.
  - A response arrives after unmount and calls `setState` on a component that no longer exists.
- **Cleanup function:** React runs it before the effect re-runs and on unmount, so it marks the old effect execution as obsolete.
- **`ignore` flag (closure per execution):**
  - Each effect run has its own `ignore = false`.
  - Cleanup sets it to `true`.
  - When the response arrives, `if (ignore) return;` discards it, so only the latest execution may update state.
- **`AbortController` (real cancellation):**
  - Cleanup calls `controller.abort()`, the `fetch` rejects with an `AbortError`, and the network request is actually cancelled.
  - The `.catch` must ignore `AbortError` so it is not shown as an error state.
- **Difference:** `ignore` only discards the result, while `AbortController` also stops the request and saves bandwidth. Both prevent stale data from overwriting newer results.

## Task 5 – Add client-side routing and verify the migration

### Distinguish client-side rendering, a single-page application, and client-side routing. Compare route parameters with query parameters, and describe one benefit and one cost of the SPA architecture used here.

#### Definitions

- **Client-side rendering (CSR):** The browser builds the UI with JavaScript.
  - The server sends a nearly empty HTML shell (`<div id="root">`) plus a JS bundle.
  - React then fetches data and creates the DOM in the browser.
  - Opposite: server-side rendering (SSR), where the server sends ready-made HTML.
- **Single-page application (SPA):** An architecture with one HTML document that is loaded once.
  - Navigation does not reload the page, JavaScript swaps the visible views.
  - Application state survives navigation.
- **Client-side routing:** Mapping the URL to components in the browser.
  - Uses the History API (`pushState`), so the URL changes without a server request.
  - In this project: React Router (`Routes`, `Route`, `Link`, `useParams`).
- **How they relate:**
  - A SPA usually uses CSR and client-side routing.
  - CSR alone does not make an SPA (a multi-page site can also render each page in the browser).
  - Client-side routing is what makes the "single page" feel like multiple pages.

#### Route parameters vs. query parameters

- **Route parameter** (`/bears/:bearId`):
  - Identifies **which resource** is shown.
  - Required: without it, the route does not match.
  - Part of the path, read with `useParams()`.
  - Here: the stable bear id (slug), e.g. `/bears/polar-bear`.
- **Query parameter** (`?q=polar`):
  - Describes **how** a resource is displayed (view state: search, filter, sort).
  - Optional: a sensible default exists (`params.get('q') ?? ''`).
  - Does not affect which route matches, order does not matter.
  - Read and written with `useSearchParams()`.
- **Rule of thumb:**
  - Page makes no sense without the value → route parameter.
  - Page works with a default → query parameter.

#### SPA architecture: one benefit and one cost

- **Benefit: fast, smooth navigation without reloads.**
  - Switching between list and detail does not reload HTML, CSS or JS.
  - Data is fetched once in `App` and reused, so the detail page needs no extra request.
  - The fetch/abort/stale-request logic runs once instead of on every page.
- **Cost: slower first load and weaker SEO / first paint.**
  - The browser must download and run the JS bundle before anything meaningful appears (hence the loading state).
  - Crawlers and link previews see an empty shell unless SSR or prerendering is added.
  - Related: deep links like `/bears/polar-bear` need a server fallback to `apps/web/index.html`, otherwise a reload returns a 404.

# Playground 4

## Task 1 – Set up the API workspace

### Explain Node's event loop on the server: why does one slow synchronous operation delay every concurrent request, and how does async I/O avoid that? What is a health endpoint for, and who calls it?

#### Event loop in detail: call stack, queues and `await`
- **Call stack:** the code that is running right now. One thread, so only one thing at a time.
- **Microtask queue:** promise continuations (`.then` callbacks and the code after `await`). In Node, `process.nextTick` runs even before them.
- **Task queue (macrotasks):** timers (`setTimeout`), I/O callbacks (network, disk), events.
- **Event loop order:** run the current synchronous code until the call stack is empty → run **all** microtasks → take **one** task (e.g. the next incoming request) → microtasks again → …
- An `async` function runs synchronously up to its first `await`. If the awaited promise is still pending, the function pauses and returns a pending promise to its caller, and the caller continues synchronously.
- If the caller also uses `await`, it pauses too, so the pausing moves up the stack until it reaches a caller that does not wait (in this project: Fastify, which was called by the event loop for an incoming request).
- The code after `await` runs **at the earliest** when the current call stack is empty, and **only** when the promise has settled. It is not "after all synchronous code in the codebase": only the rest of the current call stack runs first. With a pending `fetch`, many other tasks (other requests, each with their own synchronous code) can run before the continuation.
- **In this project:** request A reaches `await fetch(...)` in `getBears()`. The handler pauses, Fastify gets a promise back, the stack is empty. The event loop picks up request B (for example `/health`) and answers it immediately. When Wikipedia answers, the promise settles, and the continuation of request A is queued as a microtask and finishes the response.
- If `getBears()` were synchronous (a blocking HTTP call), the single thread would wait about 1.3 s for Wikipedia, and no other request, not even `/health`, could be answered during that time.


#### Why one slow synchronous operation delays every request
- Node runs your JavaScript on a single thread. The event loop takes one callback from the queue, runs it to completion, then takes the next.
- A synchronous operation (huge `JSON.parse`, `readFileSync`, a CPU-heavy loop) holds that thread. No other callback can run, so all concurrent requests wait, even a trivial `/health`.

#### How async I/O avoids this
- Network, disk and timers are handed off to the OS or libuv's thread pool, and the call returns immediately.
- While the I/O is pending, the thread serves other requests. When it finishes, its callback (or the code after `await`) is queued and runs briefly.
- `await` only pauses that one function, not the thread.
- Heavy CPU work belongs in a worker thread or a separate process.

#### What a health endpoint is for
- A cheap route that answers "is this process alive and responsive?" (here: status, version, uptime).
- Callers are machines: Docker/Compose healthchecks, Kubernetes liveness/readiness probes, load balancers, uptime monitors, CI smoke tests.
- A blocked event loop shows up as a timed-out health check, which is the signal for restarting the container.

## Task 2 – Move the Wikipedia call behind a BFF

### What is a Backend for Frontend, and what moves from the browser to the server when you introduce one (shape of the data, secrets, headers, CORS, failure handling)? Why is an empty 200 on upstream failure worse than a 502?

#### Backend for Frontend (BFF)
- A Backend for Frontend is a small server that sits between a frontend and external services, built for exactly that one frontend.
- The browser talks only to this server (`/api/bears`), and the server talks to Wikipedia.

#### What moves from the browser to the server
- **Shape of the data:**
  - Parsing, image lookups and building IDs happen on the server. The browser receives a clean, typed `Bear` (`id`, `name`, `binomial`, `imageUrl`, `range`) instead of raw Wikipedia data, validated with Zod before it leaves the server.
- **Secrets:**
  - API keys and tokens stay on the server and are never shipped in the JavaScript sent to the browser. Wikipedia needs none, but for keyed services this is the main reason for the pattern.
- **Headers:**
  - The server sets headers the external service requires, such as the `User-Agent` Wikimedia asks for. Browsers do not allow scripts to set that header.
- **Cross-Origin Resource Sharing (CORS):**
  - The browser only calls its own origin, so there is no cross-origin request and Wikipedia's `origin=*` parameter is no longer needed. CORS does not apply to server-to-server calls.
- **Failure handling:**
  - Timeouts, bad status codes and unexpected responses are handled in one place and mapped to clear errors: 502 (Bad Gateway: upstream failed or sent something invalid) and 504 (Gateway Timeout: upstream was too slow). The browser only has to deal with the few outcomes of its own server.

#### Why an empty 200 is worse than a 502
- It is a lie: 200 with an empty list means "no bears exist", but the truth is "we could not find out".
- The interface cannot tell the difference, so it shows an empty page instead of its error state.
- Monitoring, health checks, logs and retries react to 5xx codes, so a 200 hides the outage.
- Caches can store the empty result and keep serving it after Wikipedia has recovered.
- A 502 or 504 immediately shows that the upstream is at fault, and which kind of fault.

## Task 3 – Design the comments API

### Curl demonstrates  201, 204, 400 and 404

POST – 201 Created
```bash
curl -i -X POST http://localhost:3000/api/bears/u-arctos/comments \
-H "Content-Type: application/json" \
-d '{"author":"Bob","text":"Nice bear!"}'
```

POST – 400 Bad Request
```bash
curl -i -X POST http://localhost:3000/api/bears/u-arctos/comments \
-H "Content-Type: application/json" \
-d '{"author":"","text":""}'
```

POST – 404 Unknown bear
```bash
curl -i -X POST http://localhost:3000/api/bears/unknown/comments \
-H "Content-Type: application/json" \
-d '{"author":"Bob","text":"Nice bear!"}'
```

GET – 200 OK (comments of one bear)
```bash
curl -i http://localhost:3000/api/bears/u-arctos/comments
```

GET – 404 Unknown bear
```bash
curl -i http://localhost:3000/api/bears/unknown/comments
```

DELETE – 204 No Content (id from the POST response)
```bash
curl -i -X DELETE http://localhost:3000/api/comments/ca06fdad-ac88-4677-b1aa-84fe2ede1696
```

DELETE – 404 Not Found
```bash
curl -i -X DELETE http://localhost:3000/api/comments/unknown
```

### Why comments survive a page reload but not an API restart
- Comments are stored in a `Map` inside the memory (heap) of the running API process, not in the browser.
- A page reload only restarts the React app. On mount, `Comments` calls `GET /api/bears/:id/comments` again, and the API process, which is still running, returns the same `Map` contents.
- An API restart ends the Node process, and the operating system frees its memory. The new process starts with an empty `Map`, so all comments are gone.
- The `Map` also lives in exactly one process: a second API instance (for example for scaling) would have its own, different comments.
### Explain safe, idempotent and cacheable methods. Why is POST used for creating and why must DELETE be idempotent? What happens when a client retries a POST after a timeout, and what does that mean for the API?

#### Safe Methods
- A method is safe if it does not modify server data.
- Example: GET only retrieves data without changing anything.

#### Idempotent Methods
- A method is idempotent if multiple identical requests have the same effect as one request.
- Example: DELETE – deleting the same comment multiple times results in the same final state (the comment stays deleted).
- PUT is also idempotent.

#### Cacheable Methods
- A method is cacheable if its response can be stored and reused to avoid unnecessary requests.
- Example: GET responses can usually be cached.

#### Why is POST used for creating?
- POST creates a new resource on the server.
- The server generates the resource ID.
- POST is not inherently idempotent because sending the same request twice can create two resources.

#### Why must DELETE be idempotent?
- Repeating the same DELETE request must have the same final effect.
- The resource remains deleted, even if a subsequent request returns 404.

#### What happens when a client retries POST after a timeout?
- The server might have created the resource even though the client never received the response.
- Retrying POST can create a duplicate resource.
- APIs can prevent this using idempotency keys, allowing repeated requests to return the original result instead of creating duplicates.

## Task 4 – One error format for everything

### Curl demonstrates `application/problem+json` with 400, 404, 502, 500

400 – Bad Request
```bash
curl -i -X POST localhost:3000/api/bears/u-arctos/comments -H 'content-type: application/json' -d '{}'
```

404 – Unknown route
```bash
curl -i localhost:3000/api/unknown
```

404 – Unknown bear
```bash
curl -i localhost:3000/api/bears/unknown/comments
```

404 – Unknown comment
```bash
curl -i -X DELETE localhost:3000/api/comments/unknown
```

502 – Bad Gateway (start the API with a wrong Wikipedia hostname via the environment)
```bash
WIKIPEDIA_API_URL=https://en.wikipedia.invalid/w/api.php npm run dev -w apps/api
```
```bash
curl -i --max-time 10 localhost:3000/api/bears
```
The same works with Docker: `WIKIPEDIA_API_URL=https://en.wikipedia.invalid/w/api.php docker compose up --build`. The UI then shows the `detail` of the problem ("Wikipedia API unreachable") instead of an empty list.

500 – Internal Server Error (provoked, own request id)
```bash
curl -i localhost:3000/api/debug/provoke -H 'x-request-id: demo-42'
```
The response carries `x-request-id: demo-42` and `"instance": "urn:request:demo-42"`, and the API log contains a line with `"reqId":"demo-42"` and the full stack trace, which the client never sees. An invalid incoming id (longer than 128 characters or with characters outside `A-Z a-z 0-9 . _ -`) is replaced by a fresh UUID.

### Why should an API have exactly one error contract? Which information must never leave the server in an error, and how do request ids connect a user's complaint to a log line?

#### Why exactly one error contract

- Clients need one parser for every failure. With a single format (RFC 9457 `application/problem+json`), the frontend reads `detail` and `status` in one place instead of handling a different shape per route.
- Consistency prevents drift. Without a central handler, every route invents its own shape (`{ error }`, `{ error, details }`, plain text), and each one has to be special-cased and tested.
- Machine-readable and human-readable parts are separated. `status` and `type` are for code, `detail` is for users, `errors` holds per-field problems.
- A central handler is the only place that decides what is exposed. One place to get the security rules right means no route can accidentally leak internals.
- Unexpected errors (framework errors, unknown routes, malformed JSON, crashes) go through the same path as expected ones, so the client never sees an HTML or plain-text error page.

#### What must never leave the server

- Stack traces and file paths, because they reveal code structure, library versions and deployment layout.
- Raw exception messages of unexpected errors (`err.message` from a crash can contain SQL, file names, hostnames, or user data).
- Internal addresses and upstream details: internal hostnames, IPs, full upstream URLs, upstream response bodies, credentials or tokens in URLs.
- Configuration and environment values: env vars, API keys, connection strings.
- Information that helps enumeration or attacks: whether a user or record exists when that is sensitive, or exact versions of the stack.
- Rule of thumb: expected errors (validation, not found, upstream down) get a deliberate, safe `detail`. Anything unexpected gets a generic "Internal Server Error", and the real cause goes only into the server log.

#### How request ids connect a complaint to a log line

- The server assigns an id per request (or accepts a sane incoming `x-request-id`) and returns it in the response header and in the problem's `instance` field.
- The same id is attached to every log line of that request (`reqId`), so all logs of one request can be found with a single search.
- A user reports a problem and gives (or the UI shows) the id from the error. Support runs `grep <id>` on the logs and sees the full story, including the stack trace the user never received.
- This makes the error response safe and still debuggable: the client gets only a generic message and an id, the server keeps the details.
- With several services, forwarding the same id downstream lets you follow one request across all of them.
- The id is only a correlation key. It must carry no meaning or sensitive data, and an incoming one should be validated or replaced (length, characters) so it cannot be used for log injection.

## Task 5 – CORS and the API contract

### Who enforces CORS, the browser or the server? What is the difference between a simple and a preflighted request? Why can Access-Control-Allow-Origin: * not be combined with credentials, and why does a BFF make most CORS problems disappear?

#### Who enforces CORS?

- The **browser**. The server only sends `Access-Control-Allow-*` headers.
- The request usually reaches the server. The browser then blocks the page's JavaScript from reading the response.
- `curl` and server-to-server calls ignore CORS, so it is not API access control.

#### Simple vs. preflighted request

- **Simple:** `GET`/`HEAD`/`POST` with only safe headers and a form-like content type. The browser sends it directly.
- **Preflighted:** `DELETE`/`PUT`/`PATCH`, `Content-Type: application/json` or custom headers. The browser first sends an `OPTIONS` request and only sends the real request if the server's answer allows it.
- Example here: `GET /api/bears` is simple, JSON `POST` and `DELETE` are preflighted.

#### Why `*` and credentials don't mix

- **Credentials** = cookies, HTTP auth, client certificates. The browser sends them automatically with the request.
- **`*`** = "public, any site may read this response". A credentialed response is personal, so `*` would let any site read the user's private data (e.g. `evil.example` fetches `bank.example/api/account` with the user's cookie and reads the answer).
- So the browser blocks this combination. The server must send one explicit origin + `Access-Control-Allow-Credentials: true` (+ `Vary: Origin`).
- Echoing back every origin is just as bad as `*`, which is why an **allow-list** is used (here: `CORS_ORIGINS`).

#### Why a BFF removes most CORS problems

- The browser only talks to its own origin, so there are no cross-origin requests, no preflights and no CORS headers.
- The calls to upstream services are server-to-server, where CORS does not apply.
- In this project the frontend uses relative URLs (`/api/...`) by default. In development the Vite proxy forwards them to the API, and in Docker nginx does the same (`location /api/` → `http://api:3000`). The browser sees only one origin, so no CORS is needed.
- CORS only shows up when the frontend is built with an absolute API URL (`VITE_API_BASE_URL=http://localhost:3000`) and served from another origin (`4173`). Then every request goes `4173` → `3000`, and the API's allow-list decides.

### Setup and demonstration

#### CORS configuration from the environment
- `CORS_ORIGINS` is a comma-separated allow-list, validated with zod at startup (`apps/api/src/config.ts`). Default: `http://localhost:4173,http://localhost:5173`. In `compose.yaml`, `http://localhost:8080` is added.
- Allowed methods: `GET`, `POST`, `DELETE`. Allowed request headers: `content-type`, `x-request-id`. Exposed response headers: `x-request-id`, `location` (so the frontend can read them). Preflight results are cached for 600 s (`maxAge`).

#### Observing the failing and the successful cross-origin request
1. Start the API with an allow-list that does **not** contain the preview origin:
   ```bash
   CORS_ORIGINS=http://localhost:5173 npm run dev -w apps/api
   ```
2. Build the frontend with an absolute API URL and serve it on another origin:
   ```bash
   VITE_API_BASE_URL=http://localhost:3000 npm run build -w apps/web && npm run preview -w apps/web
   ```
3. Open `http://localhost:4173`: in DevTools the request to `/api/bears` fails with a CORS error (no `Access-Control-Allow-Origin` header).
4. Restart the API with the default allow-list (`npm run dev -w apps/api`) and reload. Writing a comment shows an `OPTIONS` preflight (204 with `Access-Control-Allow-Methods`/`-Headers`), followed by the real JSON `POST` (201). Deleting a comment shows the same for `DELETE` (204).

#### OpenAPI from zod
- All route schemas (params, body, responses) are zod schemas, wired into Fastify with `fastify-type-provider-zod`. The same schemas validate requests, serialize responses and type the handlers.
- `@fastify/swagger` turns them into an OpenAPI 3.1 document using `jsonSchemaTransform`. Schemas registered with `.meta({ id })` (`Bear`, `Comment`, `CreateComment`, `Problem`) appear as named components and are referenced via `$ref`. The library creates an input and an output variant of each.
- `/api/docs` serves the Swagger UI (`/api/docs/json` the raw document). It lists every API route with its 4xx/5xx responses, which all point to the `Problem` schema.
# Playground 5

## Task 1 – Add PostgreSQL to the stack

### Liveness versus readiness: who uses each, and what goes wrong if the readiness check includes too many dependencies? Why is a connection pool necessary, and what limits its size?

#### Liveness (`/health`)
- Answers "is this process alive and is its event loop responsive?"
- Checks nothing external, only that the process can answer a request (here: status, version, uptime).
- **Who uses it:** the orchestrator (Docker healthcheck, Kubernetes liveness probe).
- **Consequence on failure:** the container is restarted, because a restart is the only thing that helps a hung or deadlocked process.
- Must stay cheap and independent of dependencies. Otherwise a database outage would make every API container restart in a loop, although restarting does not fix the database.

#### Readiness (`/health/ready`)
- Answers "can this instance serve real traffic right now?"
- Checks the dependencies the instance cannot work without (here: `SELECT 1` against PostgreSQL through the pool). Returns 200 if the database answers, otherwise a 503 Problem.
- **Who uses it:** load balancers, Kubernetes readiness probes, rolling deployments, `depends_on: condition: service_healthy` in Compose.
- **Consequence on failure:** the instance is taken out of the load balancer (no traffic), but **not** restarted. As soon as the check passes again, it gets traffic again.
- Useful during startup (pool not ready, migrations still running) and during short database outages.

#### What goes wrong with too many dependencies in the readiness check
- **Cascading failure:** if the check also includes optional or external services (e.g. Wikipedia), a short outage there marks **all** instances as not ready at the same time. The load balancer then has no healthy instance left, and the whole API is down, although most routes (e.g. comments) would still work.
- **Shared dependency = shared fate:** every instance checks the same dependency, so they all fail together. Readiness is meant to take out *one* broken instance, not the whole fleet.
- **Flapping:** slow or unstable dependencies make instances go in and out of the load balancer.
- **Load amplification:** every probe of every instance hits every dependency. Expensive checks (real queries, upstream HTTP calls) add load exactly when the system is already under stress.
- **Slow probes:** each additional network call adds latency, and probes may time out even though the instance itself is fine.
- **Rule of thumb:** only check what this instance strictly needs to serve requests (here: its own database). Optional upstreams are handled per request (502/504, fallback, cache), not in the readiness check.

#### Why a connection pool is necessary
- Opening a PostgreSQL connection is expensive: TCP handshake, TLS, authentication, and PostgreSQL forks a dedicated **backend process** per connection (several MB of RAM each).
- A connection per request would add this cost to every request (milliseconds of latency) and, under load, open hundreds of connections until `max_connections` is reached and new requests fail.
- A pool opens a limited number of connections once and **reuses** them. A request borrows a connection, runs its query and returns it.
- If all connections are in use, further requests **wait** in the pool's queue (here at most `connectionTimeoutMillis: 2000`) instead of overloading the database. This is natural backpressure.
- In this project: exactly one `pg.Pool` per process (`apps/api/src/db.ts`), shared by all requests, closed on shutdown (`onClose` → `pool.end()`).

#### What limits the pool size
- **PostgreSQL's `max_connections`** (default 100), shared by **all** clients: every API instance, the worker, migrations, admin tools. Rule: `instances × pool max + others ≤ max_connections` (with some reserve).
- **Database resources:** every connection is a process with its own memory. CPU cores and disk I/O decide how many queries can really run in parallel. More connections than that only create contention (locks, context switches) and make each query slower.
- **Bigger is not faster:** a small pool (here `DB_POOL_MAX`, default 10) often gives higher throughput than a large one. A common starting point is about `cores × 2` on the database server.
- **Application side:** Node is single-threaded, so a single process rarely needs many parallel connections. Long transactions or slow queries hold connections and empty the pool faster.
- **Scaling beyond:** with many instances, a connection pooler such as PgBouncer sits in front of PostgreSQL and multiplexes many client connections onto few database connections.

## Task 2 – Model bears and comments and write the first migration

### Why migrations instead of creating tables from code at startup? What does forward-only mean, and what goes wrong when two branches both create migration 0003? Natural key (slug) versus surrogate key (uuid): when is which appropriate?

#### Why migrations instead of creating tables at startup
- **Versioned history:** every schema change is a numbered SQL file in the repository (here `apps/api/src/db/drizzle/0000_*.sql`). The schema is reviewed, diffed and versioned together with the code that needs it.
- **Reproducible:** every environment (local, CI, Docker, production) runs exactly the same steps in the same order and ends with the same schema.
- **Tracked state:** the database itself records which migrations were applied (`drizzle.__drizzle_migrations`). Each migration runs exactly once, so `db:migrate` can be run again and again safely.
- **Changing existing data:** `CREATE TABLE IF NOT EXISTS` at startup only works for an empty database. It cannot rename a column, add a `NOT NULL` column to a table with data, or move data. A migration can do all of that step by step.
- **No accidental changes:** code that "syncs" the schema on startup can silently drop or change columns in production. A migration is an explicit, reviewed step.
- **Separation:** the API only runs queries, it does not decide the schema. Migrations run as a separate step before the server starts (here: `migrate.js && seed.js && server.js` in `compose.yaml`).

#### Forward-only
- Migrations are only ever **added**, never edited or deleted once they were applied somewhere (shared branch, CI, production).
- A mistake is fixed with a **new** migration (e.g. `0004_fix_column`), not by changing `0003`.
- Reason: a database that already ran the old version of `0003` would never run the changed version again, so environments drift apart. Drizzle also stores a hash, and an edited migration can break the history check.
- Down migrations (rollback) are often skipped, because undoing a migration that dropped data is impossible anyway. Rolling back means: deploy the old code, and repair with a new forward migration.

#### Two branches both create migration 0003
- Branch A creates `0003_add_report_count.sql`, branch B creates `0003_add_users.sql`, both based on `0002`.
- **Conflicts after the merge:**
  - Two files with the same number: the order is unclear, and the migration journal (`meta/_journal.json`) and snapshots conflict.
  - Each snapshot only knows its own branch, so the next `drizzle-kit generate` produces wrong diffs (it may try to create or drop the other branch's changes again).
  - A database that already ran A's `0003` (e.g. a shared dev database) has recorded "0003 done" and may skip B's `0003`, or the run fails because the history does not match.
  - If both touch the same table or column, the result depends on the order.
- **How to solve it:**
  - Before merging, rebase on main, delete your own unmerged migration and run `drizzle-kit generate` again, so it becomes `0004` and is based on the merged schema.
  - Generate migrations late (just before merging) and keep migration PRs small.
  - CI check: run all migrations on an empty database and check that `drizzle-kit generate` produces no new changes.

#### Natural key (slug) vs. surrogate key (uuid)
- **Natural key:** a value that has a meaning in the domain and identifies the row anyway, here the bear slug (`u-arctos`, derived from the binomial).
  - Readable, can be used directly in URLs (`/api/bears/u-arctos`), no extra lookup column needed.
  - The seed can **upsert** on it (`ON CONFLICT (id)`), because the same bear always gets the same id.
  - Risk: if the value changes (renamed species, new slug rule), the primary key and every foreign key that points to it must change.
  - Appropriate when the value is **stable, unique and comes from the domain**, as for a small, curated set like bear species.
- **Surrogate key:** a generated value without meaning, here `comments.id` as `uuid` (`gen_random_uuid()`).
  - Never changes, because it is independent of the content. Author or text can be edited without touching the key.
  - Can be generated without coordination (in the database or in the app), and a UUID does not reveal how many rows exist or allow guessing the next id (unlike `1, 2, 3`).
  - Downsides: larger than an integer, not readable, and random UUIDs spread inserts across the index (UUIDv7 is time-ordered and avoids this).
  - Appropriate for **entities created by users** with no natural unique attribute, like comments.
- **In this project:** `bears.id` is a natural key (slug), `binomial` is additionally `UNIQUE`. `comments.id` is a surrogate key (uuid), and `comments.bear_id` references the slug with `ON DELETE CASCADE`.

## Task 3 – Introduce a repository layer

### What does the repository hide, and what does it cost? Explain the N+1 problem using "comments for all bears" and show how your repository avoids it.

#### What the repository hides
- **The storage technology:** route handlers only know `BearRepository` and `CommentRepository` (`apps/api/src/repositories/types.ts`). Whether the data comes from PostgreSQL (`drizzle.ts`) or a `Map` (`test/memory.ts`) is invisible to them.
- **The query language:** SQL, Drizzle calls, `WHERE`, `ORDER BY`, `RETURNING` all live in `drizzle.ts`. The handlers in `app.ts` contain no SQL and no ORM calls.
- **Mapping between database and API shape:** column names (`bear_id`, `created_at`) and types (`Date` → ISO string) are converted in `toComment()`. The API only sees the `Comment` type.
- **Database details and errors:** e.g. an id that is not a uuid would make PostgreSQL fail. The repository returns `false` ("not found"), so the route answers 404 instead of 500.
- **Where it is wired together:** only `server.ts` (the composition root) creates the Drizzle implementation and injects it via `buildApp({ repos })` and the Fastify decorator `app.repos`. The tests inject the in-memory implementation.

#### Benefits
- **Testability:** the test suite (`app.test.ts`) runs against the in-memory repositories with `app.inject()`, no database needed, fast and deterministic.
- **Exchangeability:** the storage can change (other ORM, other database, a cache in front) without touching the routes.
- **Separation of concerns:** HTTP (status codes, validation, Problem Details) in the routes, data access in the repository.
- **One place per query:** a query can be optimised (index, columns, order) in one place, instead of being copied into several handlers.

#### What it costs
- **More code and indirection:** an interface, two implementations and the wiring. For a small app this is noticeably more code than calling Drizzle in the handler.
- **Leaky abstraction:** the interface hides *how* data is loaded, so it also hides *how expensive* a call is. A harmless-looking `listByBear()` in a loop is one query per call (see N+1).
- **Lowest common denominator:** features of PostgreSQL (joins, transactions, `FOR UPDATE`, full-text search) must be exposed through the interface on purpose, otherwise they are out of reach. Every new query needs a new method.
- **Two implementations must stay in sync:** the in-memory version can behave differently from PostgreSQL (ordering, uniqueness, foreign keys, uuid validation, transactions). Tests can pass in memory and the real database can still fail, so a few integration tests against PostgreSQL are still useful.
- **Transactions across repositories:** a use case that writes into several repositories needs a shared transaction, which the interfaces have to support explicitly.

#### The N+1 problem: "comments for all bears"
- **Naive version:** load all bears (1 query), then load the comments for each bear in a loop:
  ```ts
  const bears = await repos.bears.list();                   // 1 query
  for (const bear of bears) {
    bear.comments = await repos.comments.listByBear(bear.id); // N queries
  }
  ```
- With 8 bears this is 1 + 8 = **9 queries**, with 1,000 bears 1,001. Every query costs a network round trip, a connection from the pool and planning time in PostgreSQL. The total time grows linearly with N, although the data would fit into one answer.
- The code looks harmless, because the repository hides that each call is a separate query. ORMs with lazy loading (`bear.comments` loads on access) produce the same problem implicitly.

#### How the repository avoids it
- **Every route needs exactly one query per request:**
  - `GET /api/bears` → one `SELECT` on `bears` (`list()`).
  - `GET /api/bears/:id/comments` → one `SELECT … WHERE bear_id = $1 ORDER BY created_at, id` (`listByBear()`), supported by the index on `(bear_id, created_at)`.
  - No route loads comments per bear in a loop, and the interface has no lazy loading, so there is no hidden query behind a property access.
- **If "comments for all bears" is needed**, the fix is a set-based method in the repository instead of a loop in the caller, so the query count stays constant (1 or 2) regardless of N:
  - **Batch query:** one query for all bears, one for all their comments, grouped in code:
    ```sql
    SELECT * FROM comments WHERE bear_id = ANY($1) ORDER BY bear_id, created_at;
    ```
  - **Join or aggregation:** one query that returns bears with their comments (`LEFT JOIN comments ON comments.bear_id = bears.id`, or `json_agg` per bear).
- **Rule:** the repository offers methods that match the use case ("comments for these bears"), not only "one entity at a time". The caller never loops over repository calls.

## Task 4 – Pagination, filtering and one measured index

### Why does offset pagination get slower and skip or repeat rows, and how does a cursor avoid that? What is a B-tree index, why does the column order in a composite index matter, and why may PostgreSQL ignore an index on a small table?

#### What a cursor is
- A cursor is a **bookmark**: it marks where the last page ended, so the server knows where to continue.
- It contains the **sort key of the last row** of a page, here `created_at` and `id` of the last comment. In this project it is sent to the client as an opaque string (base64url of `{ createdAt, id }`) in `nextCursor`.
- The client does not read or build it, it only sends it back: `GET /api/bears/u-arctos/comments?cursor=<nextCursor>`. `nextCursor: null` means there is no further page.
- Also called **keyset pagination**, because the next page is found by the key (the sort columns), not by counting rows.

#### Cursor vs. limit/offset
- Both are server-side pagination and both use `LIMIT` for the page size. The difference is **how the start of the next page is found**.
- **Limit/offset:** "skip n rows, then return 20".
  ```sql
  SELECT * FROM comments WHERE bear_id = 'u-arctos'
  ORDER BY created_at, id LIMIT 20 OFFSET 40;   -- page 3
  ```
- **Cursor:** "return 20 rows after this row".
  ```sql
  SELECT * FROM comments WHERE bear_id = 'u-arctos'
    AND (created_at, id) > ('2026-11-17 06:53:55.803', '436d…')
  ORDER BY created_at, id LIMIT 21;              -- 20 + 1 to know if there is more
  ```

| | Limit/offset | Cursor |
|---|---|---|
| Next page | skip n rows | everything after row X |
| Speed | slower with every page (skipped rows are still read) | constant (jumps to row X via the index) |
| New or deleted rows in between | rows are shown twice or skipped | stable |
| Jump to "page 37" | possible | not possible, only next |
| Fits | page numbers, small tables | "Load more", infinite scroll, large tables |

#### Why offset pagination gets slower
- `LIMIT 20 OFFSET 6000` means "skip 6,000 rows, then return 20". PostgreSQL cannot jump to row 6,000: it has to read the 6,000 rows (in sort order) and throw them away.
- The deeper the page, the more rows are read and discarded. The cost grows with the page number, although every page returns only 20 rows.

#### Why offset pagination skips or repeats rows
- The offset counts **positions**, not rows. If the data changes between two requests, the positions shift.
- **Repeat:** a new comment is inserted before the current position (e.g. sorted newest first). Everything moves down by one, and the last row of page 1 appears again as the first row of page 2.
- **Skip:** a comment on an earlier page is deleted. Everything moves up by one, and one row is never shown.

#### How a cursor avoids that
- The cursor stores the **sort key of the last row** of the page (here `created_at` and `id`), not a position. The next page asks "everything after this row":
  ```sql
  WHERE bear_id = $1 AND (created_at, id) > ($cursorCreatedAt, $cursorId)
  ORDER BY created_at, id LIMIT 21
  ```
- **Constant cost:** with the index, PostgreSQL jumps directly to the cursor position and reads only the next 21 rows, so a page deep in the list costs about the same as the first page.
- **Stable:** inserts or deletes elsewhere do not move the position "after row X", so no row is shown twice or skipped.
- `id` is the **tie-breaker**: many comments can have the same `created_at` (e.g. the seed). Only (`created_at`, `id`) is unique, so the order is complete and the cursor never lands "between" equal timestamps.
- Trade-off: no jumping to "page 37", only next (and previous). That fits "Load more" in the UI.

#### What a B-tree index is
- A **balanced, sorted tree**: the leaf pages hold the indexed values in sorted order together with a pointer to the table row; the inner pages lead to the right leaf.
- Every leaf is at the same depth, so finding a value takes about log(n) page reads (3–4 levels even for millions of rows).
- The leaves are linked, so after finding the start PostgreSQL can **read a range in order** (`>`, `<`, `BETWEEN`, `ORDER BY`) without sorting.
- In this project: the index (`bear_id`, `created_at`, `id`) finds the comments of one bear and returns them already sorted. The plan has no `Sort` node and reads 6 pages instead of 1,241.

#### Why the column order in a composite index matters
- A composite index is sorted by the first column, then by the second within equal first values, and so on, like a phone book (last name, first name).
- It can only be used **from the left**: it helps for `bear_id`, for `bear_id` + `created_at`, and for `bear_id` + `created_at` + `id`, but not for `created_at` alone (just as a phone book does not help to find all people called "Anna").
- Rule: **equality columns first, then the sort and range columns.** `bear_id` is compared with `=`, `created_at, id` are sorted and compared with `>`. With (`created_at`, `bear_id`), the comments of one bear would be spread over the whole index.
- The index must match the `ORDER BY` exactly (`created_at, id`). That is why the old index (`bear_id`, `created_at`) from migration `0000` was replaced: without `id`, the tie-breaker of the cursor was not covered.

#### Why PostgreSQL may ignore an index on a small table
- The planner chooses the **cheapest plan** based on statistics (number of rows and pages, value distribution).
- An index scan costs extra: reading index pages plus a random access to the table for every row found. A sequential scan reads the table pages one after another, which is cheap.
- If the table fits into a few pages (e.g. the 8 rows of `bears`, or `comments` before the seed), reading everything is faster than using the index, so the planner chooses a `Seq Scan`.
- The same happens when a condition matches a **large part** of the table: then the index would visit almost every page anyway.
- Statistics must be current: after the seed the script runs `ANALYZE comments`. Without it the planner could still believe the table is tiny and choose a bad plan.

## Task 5 – Transactions and the lost update

### Explain ACID and the lost-update anomaly. What does PostgreSQL's default isolation level (read committed) guarantee, and what not? Compare pessimistic locking, atomic updates and optimistic concurrency with a version column.

#### ACID
- **Atomicity:** a transaction happens completely or not at all. If anything fails, `ROLLBACK` undoes all its changes.
- **Consistency:** a transaction takes the database from one valid state to another; constraints (`NOT NULL`, foreign keys, `UNIQUE`) are never violated.
- **Isolation:** concurrent transactions do not see each other's unfinished work. How strictly they are separated depends on the isolation level.
- **Durability:** after `COMMIT` the change survives a crash (it is in the write-ahead log on disk).

#### Lost update
- Two transactions read the same value, both change it in the application and both write it back. The second write overwrites the first, so the first change is **lost**.
- Example from this project (`reportNaive`): request A reads `report_count = 0`, request B also reads `0`, both compute `1` and both write `1`. Two reports, but the counter is `1`.
- Measured with the script `comments-transaction-test.ts`: 50 concurrent reports ended with `report_count` 2–10 instead of 50 (see `PG5_T5_LOST_UPDATE.md`).
- It happens with the **read-modify-write** pattern: read in one statement, compute in the application, write in another statement.

#### Read committed (PostgreSQL default)
- **Guarantees:**
  - No dirty reads: a statement only sees data that was already committed, never unfinished changes of other transactions.
  - Each statement sees a snapshot as of the start of that statement.
  - A single `UPDATE` waits for a row lock held by another transaction and then works on the newest committed version of the row. So `SET report_count = report_count + 1` in one statement is safe.
- **Does not guarantee:**
  - **Lost updates** are possible with read-modify-write across two statements: the `SELECT` sees the old committed value, nothing stops a second transaction from reading the same value.
  - **Non-repeatable reads:** the same `SELECT` twice in one transaction can return different values, because each statement takes a new snapshot.
  - **Phantoms:** a repeated query can return new rows that another transaction inserted in the meantime.
- Stronger levels (`REPEATABLE READ`, `SERIALIZABLE`) detect such conflicts and abort one transaction with a serialization error, which the application then has to retry.

#### Pessimistic locking (`SELECT ... FOR UPDATE`) – used in this project
- The row is locked when it is read. Other transactions that want to lock or change the same row **wait** until the first one commits or rolls back.
- In `report`: the service opens a transaction, reads with `FOR UPDATE`, increments, writes, commits. Result: exactly 50.
- Pro: simple, works for any logic in the application (here also the "hidden at three reports" rule).
- Contra: requests wait for each other (lower throughput on one hot row), locks are held for the whole transaction, and locking several rows in different order can cause deadlocks.

#### Atomic update
- The database does the change in **one statement**: `UPDATE comments SET report_count = report_count + 1 WHERE id = $1 RETURNING report_count`.
- No separate read, so there is nothing to lose. The row lock is held only for this one statement.
- Pro: fastest and simplest for counters and similar "relative" changes.
- Contra: only works if the logic can be expressed in SQL. Conditions like "set `hidden_at` at the third report" have to move into the statement (`CASE WHEN report_count + 1 >= 3 ...`).

#### Optimistic concurrency (version column)
- Each row has a `version` column. Read the row and its version, compute, then write only if the version is unchanged:
  ```sql
  UPDATE comments SET report_count = $new, version = version + 1
  WHERE id = $1 AND version = $readVersion;
  ```
- If another transaction was faster, the `WHERE` matches **0 rows**: the application detects the conflict and retries (read again) or reports an error (e.g. `409 Conflict`).
- Pro: no locks and no waiting; good when conflicts are rare and the "transaction" spans a longer time (e.g. a user edits a form for minutes).
- Contra: on a hot row like 50 concurrent reports almost every attempt conflicts and has to be retried, which is slower than locking.

#### Comparison
| | Pessimistic (`FOR UPDATE`) | Atomic update | Optimistic (version) |
|---|---|---|---|
| Idea | lock, then change | change in one statement | change, detect conflict |
| On conflict | wait | wait (very short) | 0 rows → retry or error |
| Best for | read-modify-write logic in the app | counters, simple relative changes | rare conflicts, long edits |
| Risk | waiting, deadlocks | logic must fit into SQL | many retries on hot rows |

# Playground 6

## Task 1 – Users and password storage

### Why hash instead of encrypt, what do salt and work factor do, and why is a deliberately slow hash a feature? Why do current guidelines (NIST SP 800-63B) prefer length over composition rules? What is the trade-off between a clear 409 and user enumeration?

#### Hash instead of encrypt
- Encryption is reversible: whoever gets the key gets all passwords back. The key usually lives on the same server, so it leaks together with the database.
- Hashing is one-way: on login the entered password is hashed again (same salt and parameters) and compared.
- A leaked table only contains hashes, so an attacker has to guess every password.
- In this project: `POST /api/auth/register` hashes with argon2id and stores only `password_hash`; the API response never contains it.

#### Salt and work factor
- **Salt:** random value per password, stored with the hash.
  - Same password → different hash, so rainbow tables don't work and each hash must be cracked separately.
  - It is not secret; it only has to be unique.
- **Work factor:** how expensive one hash is (argon2id: `m` = memory, `t` = iterations, `p` = parallelism).
  - Stored in the hash, so it can be raised later as hardware gets faster.
- Example from the DB: `$argon2id$v=19$m=65536,t=3,p=4$<salt>$<hash>` (64 MiB, 3 iterations, 4 lanes)

#### Why slow is a feature
- The server hashes once per login (a few ms, the user doesn't notice), the attacker once per guess.
- Fast hashes (MD5, SHA-256) allow billions of guesses per second on a GPU.
- argon2id is slow and memory-hard: each guess needs time and lots of memory, which GPUs don't have per core, so brute force becomes very expensive.
- Downside: hashing costs server resources, so register/login need rate limiting.

#### Length over composition rules (NIST SP 800-63B)
- Length increases the search space the most; every extra character multiplies it.
- Composition rules lead to predictable patterns (`Password1!`) and passwords people can't remember, so they write them down or reuse them.
- NIST recommends: minimum length (here 12), allow long passphrases, no composition rules, no forced periodic changes, check against lists of breached passwords.

#### 409 vs. user enumeration
- A clear 409 tells the user they already have an account and should log in → good UX.
- But it also tells an attacker which emails are registered: a privacy leak and a list of targets for credential stuffing and phishing.
- Alternative: always the same answer ("check your email") and inform the owner by email → more privacy, but worse UX and email sending is needed.
- For a bear website the clear 409 is acceptable; for sensitive services (health, dating) uniform answers are better.

## Task 2 – Login and session, with a written decision

### Compare session cookies and JWTs regarding revocation, statelessness, size and storage in the browser. What does an XSS attacker get in each case, and how does `SameSite` relate to CSRF?

#### Session cookie vs. JWT
| | Session cookie (this project) | JWT |
|---|---|---|
| Revocation | delete the row → invalid immediately | valid until `exp`; needs a denylist or short lifetime + refresh token |
| Statelessness | stateful: server looks up the session on every request | stateless: signature check only, no DB lookup |
| Size | small (random id, here 43 characters) | larger (header, claims, signature), sent with every request |
| Storage in browser | `HttpOnly` cookie, not readable by JS | often `localStorage` (readable by JS) or also an `HttpOnly` cookie |

- **Revocation** is the main difference: in this project logout runs `DELETE FROM sessions`, so a copied session id is worthless at once. A stolen JWT keeps working until it expires.
- **Statelessness** helps when many servers must verify tokens without shared storage. With one API and PostgreSQL already in the stack, it brings little.
- A JWT that is revoked through a denylist is stateful again, so the main advantage is gone.

#### What an XSS attacker gets
- XSS = the attacker's JavaScript runs in the user's page.
- **JWT in `localStorage`:** the script reads the token and sends it to the attacker, who can use it from anywhere until it expires.
- **`HttpOnly` session cookie:** the script cannot read it (`document.cookie` is empty). It can only send requests from the open page, and the browser adds the cookie.
  - The attacker can act as the user only while the page is open and cannot take the session away.
  - After logout the session is gone on the server.
- Neither protects fully against XSS: the real defence is preventing XSS (React escaping, Content Security Policy).

#### `SameSite` and CSRF
- **CSRF** (Cross-Site Request Forgery): a foreign site makes the browser send a request to our API, and the browser automatically adds our cookie, so the request runs as the user.
- This only affects credentials the browser sends automatically, i.e. cookies. A JWT in an `Authorization` header is not added by the browser, so it is not vulnerable to CSRF.
- `SameSite` controls whether a cookie is sent on cross-site requests:
  - `Strict`: never cross-site, even when following a link to the site.
  - `Lax` (this project): only for top-level navigations with safe methods (`GET` link click); not for cross-site `POST`, `DELETE`, `fetch` or forms. So a foreign form cannot post as the user.
  - `None`: always sent (requires `Secure`); CSRF protection must then come from elsewhere (CSRF tokens).
- `Lax` relies on `GET` being safe: a `GET` that changes data would still be open to CSRF.

## Task 3 – Authorisation for comments

### Authentication versus authorisation, 401 versus 403. Explain RBAC and ownership checks, what an IDOR vulnerability is (OWASP A01 Broken Access Control) and why hiding a button in the client is not a security control.

#### Authentication vs. authorisation, 401 vs. 403
- **Authentication:** *who are you?* Login with email and password, afterwards the session cookie. Here `requireUser` in `app.ts`.
- **Authorisation:** *what may you do?* A decision for a known user, one action and one resource. Here `assertCanDeleteComment` in `policies/comments.ts`.

| | 401 Unauthorized | 403 Forbidden |
|---|---|---|
| Meaning | not authenticated (no or invalid session) | authenticated, but not allowed |
| Client should | log in and try again | stop; logging in again does not help |
| Here | `POST` or `DELETE` a comment without a login | `DELETE` on another user's comment |

#### RBAC and ownership checks
- **RBAC (role-based access control):** permissions belong to roles. Here `users.role` is `user` or `moderator`; a moderator may delete every comment.
- **Ownership check:** permission depends on the relation to the resource, here `comment.author_id = user.id`. A role alone cannot express "only your own".
- The rule combines both: `role === moderator || authorId === user.id`.

#### IDOR (OWASP A01)
- **IDOR (Insecure Direct Object Reference):** the API uses an object id from the request directly to access the object, without checking whether the caller may access *that* object. Changing the id in the URL is enough to read or change other users' data.
- Example here: `DELETE /api/comments/:id`. Before this task, anyone could delete any comment by sending its id.
- Fix: load the comment, compare its stored `author_id` with the session user, only then delete. The owner comes from the database and the session, never from the request.
- Hard-to-guess UUIDs are not access control.

#### Why hiding a button is not a security control
- The client is under the user's control: curl or DevTools send the request without the UI.
- Only the server check protects. Hiding the button is UX: it hides actions that would fail with 403.

## Task 4 – Harden the API

### Map your measures to the OWASP Top 10: which items do they address? Explain token bucket versus fixed window rate limiting, and what "defence in depth" means for this API.

#### Measures and OWASP Top 10 (2025)
| Measure | Protects against | OWASP |
|---|---|---|
| Rate limit on login/register (5 per minute and IP, 429 + `Retry-After`) | brute force, credential stuffing | A07 Authentication Failures |
| `@fastify/helmet` (CSP, `nosniff`, `X-Frame-Options`, HSTS) | XSS, clickjacking, MIME sniffing, missing defaults | A02 Security Misconfiguration, A05 Injection (XSS) |
| Strict CORS (fixed origins, `credentials: true`, never `*`) | foreign sites reading responses with the user's cookie | A01 Broken Access Control, A02 Security Misconfiguration |
| Body limit (10 KB, otherwise 413) | huge requests eating memory and CPU | A06 Insecure Design (resource consumption, DoS) |
| zod on params, query, body and environment | invalid or malicious input, wrong config at startup | A05 Injection, A02 Security Misconfiguration |
| Secrets only from env, `.env.example`, gitleaks in CI | passwords and keys leaked through git | A04 Cryptographic Failures, A07 (hard-coded credentials) |

#### Token bucket vs. fixed window
- **Fixed window:** count requests per key (here: IP) in a fixed time window, e.g. max 5 per minute; the counter resets when the window ends.
  - Simple and cheap: one counter per key.
  - Weakness: bursts at the boundary. 5 requests at the end of one window and 5 at the start of the next → 10 requests in a few seconds.
  - `@fastify/rate-limit` works like this; for login that is enough, because a few attempts per minute still make brute force useless.
- **Token bucket:** each key has a bucket with up to N tokens; tokens refill at a steady rate (e.g. 1 every 12 s). Each request takes one token; empty bucket → 429.
  - Allows short bursts up to N, but the long-term rate can never exceed the refill rate.
  - Smoother and fairer, but needs per-key state (tokens + last refill time).

#### Defence in depth
- No single measure is perfect, so several independent layers are combined; if one fails, the next one still protects.
- Brute force on login: long passwords (Task 1) → slow argon2id hash → rate limit → same error for wrong email and wrong password.
- XSS: React escapes output → CSP from helmet blocks foreign scripts → `HttpOnly` cookie cannot be stolen → `SameSite=Lax` and strict CORS limit what foreign sites can do.
- Access: zod rejects invalid input → `requireUser` (401) → policy check (403) → database constraints (FK, unique).

#### Helmet
Security headers set by `@fastify/helmet` on every API response (CSP, HSTS, nosniff, X-Frame-Options, Referrer-Policy):
- `Content-Security-Policy` – scripts, styles, images only from allowed sources → injected scripts don't run (XSS)
- `Strict-Transport-Security` – browser uses only HTTPS for this site for one year → no downgrade to HTTP
- `X-Content-Type-Options: nosniff` – browser trusts the `Content-Type` and doesn't guess → JSON/text is never run as a script
- `X-Frame-Options: SAMEORIGIN` – page can only be embedded in an iframe by itself → no clickjacking
- `Referrer-Policy: no-referrer` – no source URL sent when following links → no URL leaks to other sites
- `Cross-Origin-Opener-Policy: same-origin` – foreign windows get no access to our window → no `window.opener` attacks
- `Cross-Origin-Resource-Policy: same-origin` – responses can only be embedded by the same origin → foreign sites can't load our API responses
```bash
curl -I http://localhost:8080/api/bears
```
# Playground 7

## Task 1 – HTTP caching with ETags

### Freshness versus validation, private versus public caches, `no-store` versus `no-cache`, and what `Vary` is for. Map the client-side strategies from the PWA unit (cache first, network first, stale-while-revalidate) to server headers.

#### Freshness vs. validation
- **Freshness:** `max-age=60` → for 60 s the cache answers itself, no request to the server at all.
- **Validation:** after that the cache asks the server with `If-None-Match: <etag>`. Same ETag → `304 Not Modified` with empty body (only headers travel), otherwise `200` with the new body and a new ETag.
- Our ETag is a SHA-1 hash of the JSON body, so any data change automatically produces a new ETag.

#### Private vs. public caches
- **Private cache:** the browser of one user. May store personal data.
- **Public / shared cache:** proxy, CDN, nginx. One stored response is served to many users → must never contain user-specific data.
- `public` on `/api/bears` and `/api/bears/:id` (same for everyone). Everything else (comments, `/api/auth/*`, errors) gets `private, no-store` by default, so a response with a session cookie can never be stored by a shared cache.

#### `no-store` vs. `no-cache`
- `no-store`: never write the response to any cache.
- `no-cache`: may be stored, but must be revalidated with the server before every use (304 or 200).

#### `Vary`
- Tells a cache which request headers change the response, so it stores one variant per value (e.g. `Vary: Origin` from CORS, `Vary: Accept-Encoding` for gzip). Without it a cache could serve a response meant for another origin/encoding.

#### PWA strategies → server headers
| Client strategy (Service Worker) | Server header |
|---|---|
| Cache first | long `max-age` (e.g. `max-age=31536000, immutable` for hashed assets) |
| Network first | `no-cache` + `ETag` (always ask, 304 if unchanged) |
| Stale-while-revalidate | `max-age=60, stale-while-revalidate=300` (serve the old copy, refresh in the background) |

```bash
curl -i http://localhost:8080/api/bears
curl -i -H 'If-None-Match: "<etag from above>"' http://localhost:8080/api/bears   # -> 304
```

## Task 2 – Server-side cache for the upstream

### Cache-aside versus read-through, TTL versus event-based invalidation, and the cache stampede problem. When would you move the cache to Redis, and what changes for cache keys and invalidation with several API instances?

#### Cache-aside vs. read-through
- **Cache-aside:** the application checks the cache itself; on a miss it loads from the DB/upstream and puts the result into the cache. The cache knows nothing about the data source. Used here: `createCache` in `cache/cache.ts`.
- **Read-through:** the application only talks to the cache; on a miss the cache loads the data itself (it knows the loader). Simpler for the caller, but the cache is coupled to the data source.

#### TTL vs. event-based invalidation
- **TTL:** an entry expires after a fixed time (60 s for bears). Simple, needs no knowledge of writes, but data can be stale for up to the TTL.
- **Event-based:** the cache is cleared exactly when the data changes (here: `upsertMany` from the seed or `POST /api/bears/refresh`). Always fresh, but every write path must trigger it; a forgotten path means stale data forever.
- We use both: event-based (refresh clears the cache directly, the seed in its own process sends `NOTIFY bears_changed`, the API listens), TTL as a safety net if a change is ever missed.

#### Cache stampede
- A popular entry expires (or the cache is cold) and many requests miss at the same time → all of them hit the DB/upstream at once → overload exactly when the cache is not helping.
- Fix used here: **request coalescing** – only the first miss loads, the others wait for the same promise (`lru-cache` `fetch()`). 50 parallel cold requests → 1 DB query.
- Other options: stale-while-revalidate (serve the old value while one request refreshes), random jitter on the TTL.

#### When Redis, and what changes with several instances
- In-process cache: each API instance has its own copy. With several instances (horizontal scaling) they hold different data, an invalidation only clears one instance, and every instance warms up on its own. Memory is also lost on restart.
- **Redis:** one shared cache for all instances – move there when there are several instances, the cache must survive restarts, or it gets too big for the process.
- **Keys:** must be unique and complete across instances, e.g. with a prefix and version: `bears:v1:list:q=bear`, `bears:v1:id:u-arctos`. Everything that changes the response must be part of the key.
- **Invalidation:** a `DEL` (or a version bump of the key prefix) in Redis reaches all instances at once. If an in-process cache is kept in front of Redis, instances must be told via pub/sub. Coalescing across instances needs a lock (e.g. `SET key NX PX`), otherwise each instance still makes one upstream call.

## Task 3 – Live comments with Server-Sent Events

### Compare polling, long polling, SSE and WebSockets and justify SSE for this case. What does ordering per entity mean, how does the server deal with a slow consumer (backpressure), and why does the in-process bus stop working with two API instances?

#### Implementation in short
- `GET /api/bears/:id/comments/stream` (`text/event-stream`), in-process bus `events/comments.ts` (`EventEmitter`). `POST` and `DELETE` publish `comment.created` / `comment.deleted`; the stream only forwards events of its bear.
- Event id = cursor of the comment (`createdAt` + `id`, like the pagination cursor). On first connect the server sends `event: ready` with the id "now".
- Heartbeat `: heartbeat` every 15 s; `retry: 1000` → the browser reconnects after 1 s.
- Reconnect: the browser sends `Last-Event-ID`; the server loads all newer comments **from the DB** and sends them as `comment.created`. That is why catching up also works after an API restart (the in-process bus is empty then).
- React: `subscribeToComments` (`EventSource`) in `Comments.tsx`; already known ids are skipped (own comment arrives via POST response and via the stream).
- Limitation: deletes that happen while a client is disconnected are not replayed (deleted rows are gone from the DB); the next reload shows the correct list. A small events table would fix that.

#### Polling vs. long polling vs. SSE vs. WebSockets
| | How | Pros | Cons |
|---|---|---|---|
| Polling | client asks every n seconds | trivial, works everywhere | delay up to n s, many empty requests |
| Long polling | request stays open until there is news, then a new request | near real time with plain HTTP | one request per event, reconnect logic by hand |
| SSE | one long HTTP response, server writes events | plain HTTP, auto-reconnect + `Last-Event-ID` built into `EventSource`, works through proxies, cookies are sent | server → client only, text only |
| WebSockets | own bidirectional protocol after an upgrade | both directions, binary, low overhead | own protocol, no built-in reconnect/resume, more work with proxies and auth |

**Why SSE here:** data only flows server → client (new/deleted comments); writing still uses the normal REST `POST`/`DELETE` with validation and auth. SSE gives reconnect and resume (`Last-Event-ID`) for free and runs over the existing HTTP stack (Vite proxy, nginx, session cookie).

#### Ordering per entity
- Events of **one** entity (here: the comments of one bear) must arrive in the order they happened – a `deleted` must not arrive before its `created`.
- Across different bears no global order is needed. The server only guarantees order per stream: one process, events are written in the order they are published; the event id (`createdAt`, `id`) is ordered the same way as the DB query used for catch-up.

#### Slow consumer (backpressure)
- A client that reads slower than events are produced: `res.write()` buffers in memory → with many slow clients memory grows without limit.
- Options: check the return value of `res.write()` / `writableLength` and drop the connection above a limit (the client reconnects with `Last-Event-ID` and catches up from the DB); drop or coalesce events for that client; bounded queue per client. The client is never allowed to slow down the producer or other clients.

#### Two API instances
- `EventEmitter` only exists inside one Node process. With two instances behind a load balancer, a comment posted on instance A only reaches streams connected to A; clients on B see nothing until they reload.
- Fix: a shared bus all instances subscribe to – e.g. PostgreSQL `LISTEN/NOTIFY` (as for the bear cache in Task 2), Redis Pub/Sub or a message broker. Catch-up via the DB keeps working, since every instance reads the same database.

## Task 4 – Background jobs with a PostgreSQL queue

### Why not do the work in the request? Explain at-least-once versus at-most-once delivery, why `SKIP LOCKED` is needed, what a visibility timeout is, and when you would switch to a broker such as Redis with BullMQ or RabbitMQ.

#### Implementation in short
- Table `jobs` (migration `0006_jobs`): `id`, `type`, `payload` (jsonb), `status` (`pending` → `running` → `done` / `dead`), `attempts`, `run_at`, `locked_at`, `last_error`.
- `POST /api/bears/:id/comments` enqueues `moderate-comment`; the worker (`src/worker.ts`, `npm run worker`, Compose service `worker`) hides the comment (`hidden_at`) if it contains a word from the block list (`jobs/handlers.ts`).
- Claim: `UPDATE jobs SET status = 'running', locked_at = now() WHERE id = (SELECT … FOR UPDATE SKIP LOCKED LIMIT 1)`, committed right away.
- Failure: `attempts + 1`, `last_error`, `run_at = now() + 2^attempts s` (2 s, 4 s); after the third failure `dead`.
- Worker killed during a job: the job stays `running`; after the visibility timeout (30 s) another worker takes it again and finishes it.

#### Why not in the request?
- The client waits for work it doesn't need to wait for → slow responses, and a timeout of the client would cancel or repeat the work.
- If the work fails (external service down, bug), the request fails too, although the comment itself was saved fine. A job can be retried later on its own.
- Load peaks: jobs are processed at the speed of the workers, the API stays fast. Workers can be scaled separately.

#### At-least-once vs. at-most-once
- **At-most-once:** a job is never run twice, but may be lost (e.g. mark as done before running it, then crash).
- **At-least-once:** a job is never lost, but may run more than once (crash after the work, before `done` is saved → it runs again after the visibility timeout).
- Our queue is **at-least-once**. Therefore handlers must be **idempotent**: `moderate-comment` only sets `hidden_at` if it is still `NULL`, running it twice changes nothing.
- "Exactly once" is not possible over a network in general; it is at-least-once + idempotent handlers.

#### Why `SKIP LOCKED`
- Without it: two workers run the same `SELECT … FOR UPDATE` → the second one waits for the lock of the first one, then gets the same (already taken) row or blocks → no parallelism, or the same job twice without `FOR UPDATE`.
- With `SKIP LOCKED`: rows locked by another transaction are skipped, every worker immediately gets a different free job. Tested: 2 workers, 30 jobs, no job started twice.

#### Visibility timeout
- A claimed job is "invisible" to other workers for a while (`status = 'running'`, `locked_at`). If the worker does not finish it within that time (crash, `kill -9`), the job becomes visible again and another worker takes it (here: `locked_at < now() - 30 s`).
- Too short: a slow but healthy job is taken a second time. Too long: a crashed job waits long before it is retried.

#### When to switch to a broker (Redis/BullMQ, RabbitMQ)
- PostgreSQL is enough while the job volume is moderate and transactions with the business data matter (job and data in the same database).
- Switch when: very many jobs per second (polling and row locks load the DB), push instead of polling, features like priorities, rate limiting per queue, delayed/repeating jobs, dashboards (BullMQ), or routing/fan-out between several services (RabbitMQ).
- Price: one more system to run and monitor, and job + data are no longer in one transaction (outbox pattern needed).

## Task 5 – Idempotency end to end

### Why is exactly-once delivery impossible end to end, and how do idempotent operations give the same guarantee in practice? Connect this to the idempotent HTTP methods from Playground 4 and to the retries in Task 4.

#### Implementation in short
- `POST /api/bears/:id/comments` accepts `Idempotency-Key`. Table `idempotency_keys` (migration `0007`): primary key (`user_id`, `key`), `fingerprint` (SHA-256 of bear id + body), `response` (the stored comment).
- One transaction: insert key → insert comment → store response. A concurrent request with the same key waits at the key insert until the first transaction commits, then gets the conflict and returns the stored response.
- Same key + same request → the stored 201 (no new comment, no second event or job). Same key + different request → 422.
- Test: `npm run idempotency:test -w apps/api` (20 concurrent POSTs with one key) → 20 × 201, all identical, 1 comment; same key with another body → 422.
- Job: `moderate-comment` only sets `hidden_at` if it is still `NULL` → running it again changes nothing.

#### Why exactly-once is impossible
- Client and server only communicate over messages that can be lost. If the client gets no answer, it cannot know whether the request was lost (nothing happened) or the response was lost (it already happened).
- It has two choices: not retry → maybe lost (**at-most-once**), or retry → maybe twice (**at-least-once**). No protocol can tell the two cases apart for sure (two generals problem).

#### Idempotency as the practical answer
- Choose at-least-once (retry until there is an answer) and make the operation **idempotent**: executing it twice has the same effect as once.
- "Effectively once" = at-least-once delivery + idempotent processing. The duplicate still arrives, but it does not change anything.

#### Connection to Playground 4 (HTTP methods)
- `GET`, `PUT`, `DELETE` are idempotent by definition: repeating them gives the same server state, so clients and proxies may retry them safely.
- `POST` is not idempotent: a retry after a timeout creates a second comment. The `Idempotency-Key` makes this one POST idempotent: the client sends the same key on every retry, the server recognises it and answers with the stored result.

#### Connection to Task 4 (retries)
- The job queue is at-least-once: a job of a crashed worker is run again after the visibility timeout, a failed job is retried with backoff. The same job can therefore run twice.
- So every handler must be idempotent: `moderate-comment` only hides the comment if `hidden_at IS NULL`; a second run finds it already hidden and does nothing.
