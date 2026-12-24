<script lang="ts">
	import * as Select from '#lib/components/ui/select/index.js';
</script>

<p>Words panel</p>
<Select.Root type="single">
	<Select.Trigger aria-label="Language">English</Select.Trigger>
	<Select.Content>
		<Select.Item value="en" label="English">English</Select.Item>
	</Select.Content>
</Select.Root>
