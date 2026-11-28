import type { KeyView } from "./view";
import type { FramePlan } from "./motion";

/** Minimal timer surface, injectable so tests never wait in real time. */
export interface AnimationClock {
	setTimeout(callback: () => void, ms: number): unknown;
	clearTimeout(handle: unknown): void;
}

export const realClock: AnimationClock = {
	setTimeout: (callback, ms) => {
		const handle = setTimeout(callback, ms);
		handle.unref?.();
		return handle;
	},
	clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export type FrameHandler = (view: KeyView, index: number) => void;

/**
 * Runs one flipbook per key. Scheduling all frames up front keeps the timing
 * deterministic and makes cancellation a single, complete clear: a new update,
 * a settings change, disappearance or plugin shutdown can never leave a stray
 * timer painting an old frame.
 */
export class KeyAnimator {
	private handles: unknown[] = [];

	constructor(private readonly clock: AnimationClock = realClock) {}

	get active(): boolean {
		return this.handles.length > 0;
	}

	play(plan: FramePlan, onFrame: FrameHandler): void {
		this.cancel();
		const last = plan.frames.length - 1;
		plan.frames.forEach((view, index) => {
			const handle = this.clock.setTimeout(
				() => {
					if (index === last) this.handles = [];
					onFrame(view, index);
				},
				plan.staggerMs + plan.frameMs * index,
			);
			this.handles.push(handle);
		});
	}

	cancel(): void {
		for (const handle of this.handles) this.clock.clearTimeout(handle);
		this.handles = [];
	}
}
