<script lang="ts">
	// A plain app window with a Mac title bar: the Tauri example's main window.
	import { ModeWatcher } from 'mode-watcher';
	import { Input } from '../dist/components/ui/input/index.js';
	import { Textarea } from '../dist/components/ui/textarea/index.js';
</script>

<ModeWatcher defaultMode="system" />

<div class="bg-background text-foreground flex h-dvh flex-col">
	<header
		data-tauri-drag-region="deep"
		class="border-border flex h-[52px] flex-none items-center justify-center border-b text-sm font-semibold select-none"
	>
		Jotter
	</header>
	<main class="flex flex-col gap-3 p-5">
		<Input aria-label="Title" placeholder="Title" />
		<Textarea aria-label="Note" placeholder="Write a note" rows={8} />
		<p class="text-muted-foreground text-sm">Notes are saved as you type.</p>
	</main>
</div>
