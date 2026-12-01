"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { motion } from "framer-motion";
import {
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  SlidersHorizontal,
} from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";
import { saveDashboardLayoutAction } from "@/app/actions/profile";
import { useAppReducedMotion } from "@/components/motion/motion-provider";
import { StaggerCard } from "@/components/motion/primitives";
import type { DashboardBlockId } from "@/lib/keyboard/shortcuts";
import { SPRING_SOFT } from "@/lib/motion";

interface DashboardBlockItem {
  id: DashboardBlockId;
  title: string;
  content: ReactNode;
}

function SortableBlock({
  item,
  index,
  total,
  isEditing,
  onMove,
}: {
  item: DashboardBlockItem;
  index: number;
  total: number;
  isEditing: boolean;
  onMove: (from: number, to: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id, disabled: !isEditing });
  const reducedMotion = useAppReducedMotion();

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <motion.div
      ref={setNodeRef}
      layout={!isDragging && !reducedMotion ? "position" : false}
      transition={SPRING_SOFT}
      style={style}
      className={`relative ${isDragging ? "z-30 scale-[1.01] opacity-90 shadow-lg" : ""} ${
        isEditing
          ? "rounded-2xl border border-dashed border-[var(--accent)]/60 p-2"
          : ""
      }`}
    >
      {isEditing && (
        <div className="mb-2 flex items-center justify-end gap-1 px-1">
          <span className="mr-auto text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
            {item.title}
          </span>
          <button
            type="button"
            aria-label={`Mover bloco ${item.title} para cima`}
            disabled={index === 0}
            onClick={() => onMove(index, index - 1)}
            className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] disabled:opacity-35"
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`Mover bloco ${item.title} para baixo`}
            disabled={index === total - 1}
            onClick={() => onMove(index, index + 1)}
            className="rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] disabled:opacity-35"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={`Arrastar bloco ${item.title}`}
            {...attributes}
            {...listeners}
            className="cursor-grab rounded-lg p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-muted)] active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
      <StaggerCard index={index} onceKey={`inicio-block:${item.id}`}>
        {item.content}
      </StaggerCard>
    </motion.div>
  );
}

export function ReorderableDashboard({
  initialOrder,
  blocks,
}: {
  initialOrder: DashboardBlockId[];
  blocks: Partial<Record<DashboardBlockId, { title: string; content: ReactNode }>>;
}) {
  const [order, setOrder] = useState<DashboardBlockId[]>(initialOrder);
  const [isEditing, setIsEditing] = useState(false);
  const [, startTransition] = useTransition();

  const visibleOrder = order.filter((id) => Boolean(blocks[id]?.content));

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  function persistOrder(next: DashboardBlockId[]) {
    setOrder(next);
    startTransition(async () => {
      await saveDashboardLayoutAction(next);
    });
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = order.indexOf(active.id as DashboardBlockId);
    const newIndex = order.indexOf(over.id as DashboardBlockId);
    if (oldIndex < 0 || newIndex < 0) return;
    persistOrder(arrayMove(order, oldIndex, newIndex));
  }

  function handleMove(from: number, to: number) {
    if (to < 0 || to >= visibleOrder.length) return;
    const fromId = visibleOrder[from];
    const toId = visibleOrder[to];
    if (!fromId || !toId) return;
    const fullFrom = order.indexOf(fromId);
    const fullTo = order.indexOf(toId);
    if (fullFrom < 0 || fullTo < 0) return;
    persistOrder(arrayMove(order, fullFrom, fullTo));
  }

  return (
    <div className="space-y-4">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={visibleOrder}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-4">
            {visibleOrder.map((id, index) => {
              const block = blocks[id];
              if (!block) return null;
              return (
                <SortableBlock
                  key={id}
                  item={{ id, ...block }}
                  index={index}
                  total={visibleOrder.length}
                  isEditing={isEditing}
                  onMove={handleMove}
                />
              );
            })}
          </div>
        </SortableContext>
      </DndContext>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setIsEditing((prev) => !prev)}
          className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
            isEditing
              ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
              : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
          }`}
        >
          {isEditing ? (
            <>
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Concluir edição
            </>
          ) : (
            <>
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Editar tela
            </>
          )}
        </button>
      </div>
    </div>
  );
}
