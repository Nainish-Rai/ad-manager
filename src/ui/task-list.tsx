'use client'

import * as React from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'

import { Collapsible as CollapsiblePrimitive } from '@base-ui/react/collapsible'

import { TextShimmer } from '@/ui/text-shimmer'
import { cn } from '@/ui/utils'

// Copied from nainish-agents-kit (Glaze). Local changes: Base UI's Collapsible in place of the kit's wrapper,
// and plain digits in place of torph's digit roll, so the app needs no extra dependency.
const Collapsible = CollapsiblePrimitive.Root
const CollapsibleTrigger = CollapsiblePrimitive.Trigger
const CollapsibleContent = CollapsiblePrimitive.Panel

/*
 * Measured on the original (light | dark):
 * - Card 448 wide (max-w-md), 1px border, radius 14, card background, no shadow. Header 44 tall (12/14 padding,
 *   gap 12): 14px status icon, 14/20 bold title, "N / total" count (14/20, tabular, muted) and a 14px chevron.
 * - Rows 26 tall (3px padding, gap 12), list padding 0 56 8 14 and pulled up 4px under the header.
 * - Row icon: dashed ring (muted-foreground/60) -> ring (foreground) -> filled disc (foreground/45) with a check
 *   in the card colour. Opacity and colour swap in 160ms, the check draws 220ms after 110ms, all on E1.
 * - Done label: foreground/45 with a 1px strike that scales in from the left (280ms, 40ms delay, E1; 150ms back).
 * - Active label: text shimmer, 1350ms per sweep, 46px either side of the band's centre.
 * - One circled-arrow marker and one percent pill slide between rows: 26px per row, 260ms E1. Both fade and
 *   shrink to 0.6 in 160ms when no row is active. Pill: 12/20, px 6, muted fill, digits roll (torph, 400ms E2).
 * - Header icon: a progress ring (track foreground/25, arc foreground, 320ms E1 per step). When every task is
 *   done it gives way (160ms E1, scale 0.6) to a blue disc that pops to 1.2 (220ms overshoot) with a 0.5px blur
 *   pulse and a white check (300ms after 141ms, E3). Collapsed: a dashed ring that turns once per 2000ms.
 * - Count digit rolls in 220ms E3 and turns foreground (150ms) once everything is done.
 * - Collapsed, the title crossfades (150ms ease-in-out, 2px blur, 4px rise) to the active task's label.
 * - The blue (#2563eb in both themes) has no theme token; it lives in --task-list-done on the root.
 * - Reduced motion: no shimmer, no digit roll, no icon transitions; the marker and pill still slide.
 */

const E1 = 'cubic-bezier(0.23, 1, 0.32, 1)'
const E3 = 'cubic-bezier(0.22, 1, 0.36, 1)'

const KEYFRAMES = `
@keyframes task-list-spin { to { rotate: 360deg } }
@keyframes task-list-blur { 0% { filter: blur(0) } 33% { filter: blur(0.5px) } 100% { filter: blur(0) } }
`

export type TaskState = 'pending' | 'active' | 'done'

export type TaskProps = Omit<React.ComponentProps<'li'>, 'children'> & {
  /** Where the task stands. */
  state?: TaskState
  /** Percent complete (0-100) shown in the pill while the task is active. */
  progress?: number
  /** The task label. */
  children?: React.ReactNode
}

type TaskListContextValue = { reduced: boolean }
const TaskListContext = React.createContext<TaskListContextValue>({ reduced: false })

/** A row: status icon and label. Place inside `TaskList`. */
function Task({ state = 'pending', progress, className, children, ...props }: TaskProps) {
  const { reduced } = React.useContext(TaskListContext)
  const active = state === 'active'
  return (
    <li
      data-slot="task"
      data-state={state}
      className={cn('group/task relative flex items-center gap-3 py-[3px]', className)}
      {...props}
    >
      <TaskIcon state={state} />
      <span
        data-slot="task-label"
        data-state={state}
        className={cn(
          'relative block min-w-0 truncate text-sm leading-5 transition-colors duration-160 ease-(--task-e1) motion-reduce:transition-none',
          state === 'pending' && 'text-muted-foreground',
          state === 'active' && 'text-foreground',
          state === 'done' && 'text-foreground/45',
        )}
      >
        {active ? (
          <TextShimmer
            duration={1.35}
            active={!reduced}
            style={{ '--shimmer-spread': '46px' } as React.CSSProperties}
          >
            {children}
          </TextShimmer>
        ) : (
          children
        )}
        <span
          data-slot="task-strike"
          aria-hidden
          className={cn(
            'absolute top-[11px] left-0 block h-px w-full origin-left bg-current',
            'transition-transform duration-150 ease-(--task-e1) motion-reduce:transition-none',
            state === 'done' ? 'scale-x-100 delay-40 duration-280' : 'scale-x-0',
          )}
        />
      </span>
      {active && progress != null && <span className="sr-only">{Math.round(progress)}% complete</span>}
    </li>
  )
}

/** The 14px row icon: dashed ring, ring or checked disc. The arrow inside the ring is the list's marker. */
function TaskIcon({ state }: { state: TaskState }) {
  const layer = 'transition-opacity duration-160 ease-(--task-e1) motion-reduce:transition-none'
  return (
    <svg
      data-slot="task-icon"
      data-state={state}
      role="img"
      aria-label={state}
      viewBox="0 0 14 14"
      fill="none"
      className={cn(
        'block size-3.5 shrink-0 transition-colors duration-160 ease-(--task-e1) motion-reduce:transition-none',
        state === 'pending' && 'text-muted-foreground/60',
        state === 'active' && 'text-foreground',
        state === 'done' && 'text-foreground/45',
      )}
    >
      <circle
        cx="7"
        cy="7"
        r="6.35"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeDasharray="1.9 1.43"
        className={cn(layer, state === 'pending' ? 'opacity-100' : 'opacity-0')}
      />
      <circle
        cx="7"
        cy="7"
        r="6.3"
        stroke="currentColor"
        strokeWidth="1.3"
        className={cn(layer, state === 'active' ? 'opacity-100' : 'opacity-0')}
      />
      <circle
        cx="7"
        cy="7"
        r="7"
        fill="currentColor"
        className={cn(layer, state === 'done' ? 'opacity-100' : 'opacity-0')}
      />
      <path
        d="M4.3 7.2 6.1 8.9 9.7 5.3"
        stroke="var(--card)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={9.9}
        strokeDasharray="9.9"
        className={cn(
          'transition-[stroke-dashoffset] duration-220 ease-(--task-e1) motion-reduce:transition-none',
          state === 'done' ? 'delay-110 [stroke-dashoffset:0]' : '[stroke-dashoffset:9.9]',
        )}
      />
    </svg>
  )
}

type HeaderStatus = 'progress' | 'collapsed' | 'done'

/** The header's 14px status icon: progress ring, spinning dashed ring (collapsed) or blue check disc (all done). */
function TaskListStatus({ status, done, total }: { status: HeaderStatus; done: number; total: number }) {
  const swap = 'transition-[opacity,scale] duration-160 ease-(--task-e1) motion-reduce:transition-none'
  const ratio = total > 0 ? done / total : 0
  return (
    <span data-slot="task-list-status" data-state={status} className="relative block size-3.5 shrink-0">
      <svg
        viewBox="0 0 14 14"
        fill="none"
        aria-hidden
        className={cn(
          'absolute inset-0 block size-3.5',
          swap,
          status === 'progress' ? 'opacity-100' : 'scale-60 opacity-0',
        )}
      >
        <circle cx="7" cy="7" r="6.1" strokeWidth="1.8" className="stroke-foreground/25" />
        <circle
          cx="7"
          cy="7"
          r="6.1"
          strokeWidth="1.8"
          pathLength={100}
          strokeDasharray="100"
          strokeDashoffset={100 * (1 - ratio)}
          transform="rotate(-90 7 7)"
          className="stroke-foreground transition-[stroke-dashoffset] duration-320 ease-(--task-e1) motion-reduce:transition-none"
        />
      </svg>
      <svg
        viewBox="0 0 14 14"
        fill="none"
        aria-hidden
        className={cn(
          'text-foreground absolute inset-0 block size-3.5',
          swap,
          status === 'collapsed' ? 'opacity-100' : 'scale-60 opacity-0',
        )}
      >
        <circle
          cx="7"
          cy="7"
          r="6.35"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray="1.9 1.43"
          className="origin-center animate-[task-list-spin_2000ms_linear_infinite] [transform-box:fill-box] motion-reduce:animate-none"
        />
      </svg>
      <span
        aria-hidden
        className={cn(
          'absolute inset-0 block',
          status === 'done'
            ? 'scale-120 animate-[task-list-blur_300ms_linear] opacity-100 transition-[opacity,scale] duration-[160ms,220ms] ease-[var(--task-e1),cubic-bezier(0.34,1.96,0.94,1)]'
            : 'scale-100 opacity-0 transition-[opacity,scale] duration-200 ease-(--task-e3)',
          'motion-reduce:animate-none motion-reduce:transition-none',
        )}
      >
        <span
          className={cn(
            'absolute -inset-px rounded-full bg-(--task-list-done)',
            'shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.05),0_0.5px_0.5px_rgb(0_0_0/0.1),0_0.5px_2px_rgb(0_0_0/0.08),inset_0_-0.5px_0.5px_rgb(0_0_0/0.09)]',
          )}
        />
        <svg viewBox="0 0 14 14" fill="none" className="absolute inset-0 block size-3.5">
          <path
            d="M4.6 7.3 6.3 8.9 9.4 5.6"
            stroke="white"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={13}
            strokeDasharray="13"
            className={cn(
              'motion-reduce:transition-none',
              status === 'done'
                ? 'transition-[stroke-dashoffset] delay-141 duration-300 ease-(--task-e3) [stroke-dashoffset:0]'
                : 'transition-[stroke-dashoffset] duration-200 ease-(--task-e3) [stroke-dashoffset:13]',
            )}
          />
        </svg>
      </span>
    </span>
  )
}

/** Chevron that points up while open. */
function TaskListChevron({ open }: { open: boolean }) {
  return (
    <svg
      data-slot="task-list-chevron"
      viewBox="0 0 14 14"
      fill="none"
      aria-hidden
      className={cn(
        'block size-3.5 shrink-0 transition-[rotate] duration-160 ease-(--task-e1) motion-reduce:transition-none',
        open ? 'rotate-180' : 'rotate-0',
      )}
    >
      <path
        d="M4 5.5 7 8.5 10 5.5"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export type TaskListProps = Omit<React.ComponentProps<'div'>, 'title' | 'defaultValue' | 'onChange'> & {
  /** `Task` rows. */
  children?: React.ReactNode
  /** Header label while open. */
  title?: React.ReactNode
  /** Whether the rows are shown (controlled). */
  open?: boolean
  /** Whether the rows start shown (uncontrolled). */
  defaultOpen?: boolean
  /** Called when the header toggles the rows. */
  onOpenChange?: (open: boolean) => void
}

type TaskInfo = { state: TaskState; progress?: number; label: React.ReactNode }

function readTasks(children: React.ReactNode): TaskInfo[] {
  const tasks: TaskInfo[] = []
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement<TaskProps>(child)) return
    tasks.push({
      state: child.props.state ?? 'pending',
      progress: child.props.progress,
      label: child.props.children,
    })
  })
  return tasks
}

const ROW = 26

/**
 * A collapsible card of tasks an agent works through. The header shows progress ("2 / 5"); collapsed, it shows
 * the task in progress instead. Rows are `Task` children; the active one carries a sliding marker and percent pill.
 */
function TaskList({
  children,
  title = 'Tasks',
  open: openProp,
  defaultOpen = true,
  onOpenChange,
  className,
  style,
  ...props
}: TaskListProps) {
  const reduced = useReducedMotion() ?? false
  const [openState, setOpenState] = React.useState(defaultOpen)
  const open = openProp ?? openState
  const setOpen = (next: boolean) => {
    if (openProp === undefined) setOpenState(next)
    onOpenChange?.(next)
  }

  const tasks = readTasks(children)
  const total = tasks.length
  const done = tasks.filter((t) => t.state === 'done').length
  const activeIndex = tasks.findIndex((t) => t.state === 'active')
  const active = activeIndex >= 0 ? tasks[activeIndex] : undefined
  const complete = total > 0 && done === total
  const status: HeaderStatus = complete ? 'done' : open ? 'progress' : 'collapsed'

  // The marker and pill jump (instead of sliding) when they reappear after being hidden.
  // Tracked in state rather than a ref, since React 19's lint forbids reading refs during render.
  const [tracked, setTracked] = React.useState({ current: activeIndex, previous: activeIndex })
  if (tracked.current !== activeIndex) setTracked({ current: activeIndex, previous: tracked.current })
  const lastIndex = tracked.current !== activeIndex ? tracked.current : tracked.previous
  const slide = lastIndex >= 0 && activeIndex >= 0
  const markerIndex = activeIndex >= 0 ? activeIndex : Math.max(lastIndex, 0)
  const move = { duration: slide ? 0.26 : 0, ease: [0.23, 1, 0.32, 1] as const }
  const fade =
    activeIndex >= 0
      ? { duration: 0.26, ease: [0.23, 1, 0.32, 1] as const }
      : { duration: 0.16, ease: [0.23, 1, 0.32, 1] as const }

  const headerLabel = !open && active ? active.label : title
  const headerKey = !open && active ? `task-${activeIndex}` : 'title'

  return (
    <TaskListContext.Provider value={{ reduced }}>
      <style href="agents-ui-task-list" precedence="default">
        {KEYFRAMES}
      </style>
      <Collapsible
        data-slot="task-list"
        open={open}
        onOpenChange={setOpen}
        style={{ '--task-e1': E1, '--task-e3': E3, ...style } as React.CSSProperties}
        className={cn(
          'bg-card text-card-foreground w-full max-w-md rounded-[14px] border [--task-list-done:#2563eb]',
          className,
        )}
        {...props}
      >
        <CollapsibleTrigger
          className={cn(
            'flex w-full cursor-pointer items-center gap-3 rounded-[14px] px-3.5 py-3 text-left outline-none',
            'focus-visible:ring-ring/50 transition-shadow duration-150 ease-(--task-e1) focus-visible:ring-3',
          )}
        >
          <TaskListStatus status={status} done={done} total={total} />
          <span
            data-slot="task-list-title"
            className="relative block min-w-0 flex-1 text-sm leading-5 font-bold"
          >
            <AnimatePresence initial={false} mode="popLayout">
              <motion.span
                key={headerKey}
                className="block truncate"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: -4, filter: 'blur(2px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4, filter: 'blur(2px)' }}
                transition={{ duration: 0.15, ease: 'easeInOut' }}
              >
                {!open && active ? (
                  <TextShimmer
                    duration={1.35}
                    active={!reduced}
                    style={{ '--shimmer-spread': '46px' } as React.CSSProperties}
                  >
                    {active.label}
                  </TextShimmer>
                ) : (
                  headerLabel
                )}
              </motion.span>
            </AnimatePresence>
          </span>
          <span
            data-slot="task-list-count"
            data-state={complete ? 'done' : 'progress'}
            aria-live="polite"
            className={cn(
              'flex shrink-0 items-center gap-1 text-sm leading-5 tabular-nums transition-colors duration-150 ease-[cubic-bezier(0.4,0,0.2,1)]',
              complete ? 'text-foreground' : 'text-muted-foreground',
            )}
          >
            <span className="block whitespace-pre">
              <span className="inline-block">{String(done)}</span>
              {`\u2009/\u2009${total}`}
            </span>
            <TaskListChevron open={open} />
          </span>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div data-slot="task-list-body" className="relative -mt-1 pb-2">
            <ul data-slot="task-list-items" className="pr-14 pl-3.5">
              {children}
            </ul>
            <motion.svg
              data-slot="task-list-marker"
              aria-hidden
              viewBox="0 0 14 14"
              fill="none"
              className="text-foreground pointer-events-none absolute top-0 left-0 block size-3.5"
              initial={false}
              animate={{
                x: 14,
                y: 6 + markerIndex * ROW,
                opacity: activeIndex >= 0 ? 1 : 0,
                scale: activeIndex >= 0 ? 1 : 0.6,
              }}
              transition={{
                x: move,
                y: move,
                opacity: reduced ? { duration: 0 } : fade,
                scale: reduced ? { duration: 0 } : fade,
              }}
            >
              <path
                d="M4.4 7h4.4M7.1 5.3 8.8 7 7.1 8.7"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </motion.svg>
            <motion.span
              data-slot="task-list-progress"
              aria-hidden
              className="bg-muted text-muted-foreground pointer-events-none absolute top-0 right-3.5 block rounded-full px-1.5 text-xs leading-5 tabular-nums"
              initial={false}
              animate={{
                y: 3 + markerIndex * ROW,
                opacity: activeIndex >= 0 && active?.progress != null ? 1 : 0,
                scale: activeIndex >= 0 && active?.progress != null ? 1 : 0.6,
              }}
              transition={{
                y: move,
                opacity: reduced ? { duration: 0 } : fade,
                scale: reduced ? { duration: 0 } : fade,
              }}
            >
              <span className="inline-block">{`${Math.round(active?.progress ?? 0)}%`}</span>
            </motion.span>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </TaskListContext.Provider>
  )
}

export { TaskList, Task }
