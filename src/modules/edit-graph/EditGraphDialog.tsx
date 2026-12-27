import React, { useEffect, useState } from 'react';
import { Database, LoaderCircle } from 'lucide-react';

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { fetchContentEdits, type EditListItem, type EditStatus } from '@/services/editService';
import {
    GEO,
    GROUP_COLORS,
    GROUP_LABELS,
    buildEditGraph,
    branchPathsD,
    graphWidth,
    nodeX,
    nodeY,
    type EditGraph,
    type EditGraphNode,
    type FieldGroup,
} from './editGraph';
import { getDeclensionWord } from '@/modules/notifications-view/declension';

export interface EditGraphTarget {
    contentType: string;
    slug: string;
}

interface EditGraphDialogProps {
    target: EditGraphTarget | null;
    onClose: () => void;
}

const STATUS_LABELS: Record<string, string> = {
    accepted: 'Прийнято',
    pending: 'На розгляді',
    denied: 'Відхилено',
    closed: 'Закрито',
};

const STATUS_BADGE_COLORS: Record<string, string> = {
    pending: 'var(--warning)',
    denied: 'var(--destructive)',
    closed: 'var(--muted-foreground)',
};

const STATUS_TEXT_CLASSES: Record<string, string> = {
    pending: 'text-warning',
    accepted: 'text-success',
    denied: 'text-destructive',
    closed: 'text-muted-foreground',
};

const FIELD_LABELS: Record<string, string> = {
    name_ua: 'Імʼя UA',
    name_en: 'Імʼя EN',
    name_ja: 'Імʼя JA',
    name_native: 'Оригінальна назва',
    description_ua: 'Опис UA',
    description_en: 'Опис EN',
    title_ua: 'Назва UA',
    title_en: 'Назва EN',
    title_ja: 'Назва JA',
    title_original: 'Оригінальна назва',
    synopsis_ua: 'Опис UA',
    synopsis_en: 'Опис EN',
    synonyms: 'Синоніми',
};

const CONTENT_TYPE_TO_SEGMENT: Record<string, string> = {
    anime: 'anime',
    manga: 'manga',
    novel: 'novel',
    character: 'characters',
    person: 'people',
    article: 'articles',
    collection: 'collections',
};

const getStatusLabel = (status: EditStatus): string => STATUS_LABELS[status] ?? status;

const getFieldLabel = (field: string): string => FIELD_LABELS[field] ?? field;

const getContentTitle = (edit: EditListItem | undefined, slug: string): string => {
    const content = edit?.content;
    return content?.title_ua || content?.title_en || content?.title_original || slug;
};

const StatusIcon: React.FC<{ status: EditStatus; className?: string }> = ({ status, className }) => {
    const common = { className: cn('size-4', className), 'aria-hidden': true };
    switch (status) {
        case 'accepted':
            return (
                <svg viewBox="0 0 24 24" fill="currentColor" {...common}>
                    <path d="m9.55 15.15l8.475-8.475q.3-.3.7-.3t.7.3t.3.713t-.3.712l-9.175 9.2q-.3.3-.7.3t-.7-.3L4.55 13q-.3-.3-.288-.712t.313-.713t.713-.3t.712.3z" />
                </svg>
            );
        case 'closed':
            return (
                <svg viewBox="0 0 24 24" fill="currentColor" {...common}>
                    <path d="M18 12.998H6a1 1 0 0 1 0-2h12a1 1 0 0 1 0 2z" />
                </svg>
            );
        case 'denied':
            return (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" {...common}>
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                </svg>
            );
        case 'pending':
            return (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" {...common}>
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                </svg>
            );
        default:
            return (
                <svg viewBox="0 0 24 24" fill="currentColor" {...common}>
                    <circle cx="12" cy="12" r="4" />
                </svg>
            );
    }
};

/** Segmented fade — avoids zero-width-bbox gradient quirks on vertical lines. */
const FadeLine: React.FC<{
    x: number;
    fromY: number;
    toY: number;
    color: string;
    width?: number;
    segments?: number;
}> = ({ x, fromY, toY, color, width = 2.5, segments = 6 }) => {
    const step = (fromY - toY) / segments;
    if (step <= 0) return null;
    return (
        <>
            {Array.from({ length: segments }, (_, index) => (
                <line
                    key={index}
                    x1={x}
                    y1={fromY - step * index}
                    x2={x}
                    y2={fromY - step * (index + 1)}
                    stroke={color}
                    strokeOpacity={0.5 * (1 - index / segments) ** 1.5}
                    strokeWidth={width}
                    strokeLinecap="round"
                />
            ))}
        </>
    );
};

const ringBackground = (groups: FieldGroup[]): string => {
    if (groups.length === 1) return GROUP_COLORS[groups[0]];
    const slice = 360 / groups.length;
    const stops = groups
        .map((group, index) => `${GROUP_COLORS[group]} ${index * slice}deg ${(index + 1) * slice}deg`)
        .join(', ');
    return `conic-gradient(${stops})`;
};

const EditNodeView: React.FC<{ node: EditGraphNode; laneCount: number }> = ({ node, laneCount }) => {
    const { edit, groups, lane, isTrunk } = node;
    const x = nodeX(lane, laneCount);
    const y = node.avatarY;
    const r = GEO.nodeRadius;
    const author = edit.author;
    const statusLabel = getStatusLabel(edit.status);
    const tooltip = [
        `#${edit.edit_id}`,
        statusLabel,
        author?.username ? `@${author.username}` : null,
        node.fields.length > 0 ? node.fields.map(getFieldLabel).join(', ') : null,
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <>
            <a
                href={`/edit/${edit.edit_id}`}
                title={tooltip}
                className="absolute block rounded-full transition-transform duration-150 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{ left: x - r, top: y - r, width: GEO.nodeSize, height: GEO.nodeSize }}
            >
                <span
                    className="flex size-full rounded-full p-[3px] shadow-sm"
                    style={{ background: ringBackground(groups) }}
                >
                    <span className="flex size-full rounded-full bg-background p-[2px]">
                        {author?.avatar ? (
                            <img
                                src={author.avatar}
                                alt={author.username}
                                loading="lazy"
                                className="size-full rounded-full bg-muted object-cover"
                            />
                        ) : (
                            <span className="flex size-full items-center justify-center rounded-full bg-muted text-xs font-medium uppercase text-muted-foreground">
                                {(author?.username ?? '?').slice(0, 1)}
                            </span>
                        )}
                    </span>
                </span>
                {!isTrunk && (
                    <span
                        className="absolute -bottom-0.5 -right-0.5 flex size-3.5 items-center justify-center rounded-full border-2 border-background"
                        style={{ background: STATUS_BADGE_COLORS[edit.status] ?? 'var(--muted-foreground)' }}
                    >
                        <StatusIcon status={edit.status} className="size-2 text-white" />
                    </span>
                )}
            </a>
        </>
    );
};

const BaseNodeView: React.FC<{ row: number; laneCount: number; href: string }> = ({ row, laneCount, href }) => {
    const x = nodeX(0, laneCount);
    const y = nodeY(row);
    const r = GEO.nodeRadius;
    return (
        <>
            <a
                href={href}
                title="Початковий стан контенту — агрегатор усіх гілок (користувач 0)"
                className="absolute block rounded-full transition-transform duration-150 hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{ left: x - r, top: y - r, width: GEO.nodeSize, height: GEO.nodeSize }}
            >
                <span className="flex size-full items-center justify-center rounded-full border-[3px] border-dashed border-muted-foreground/40 bg-muted text-muted-foreground">
                    <Database className="size-4" />
                </span>
            </a>
            <span
                className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap text-[10px] leading-3 text-muted-foreground"
                style={{ left: x, top: y + r + 4 }}
            >
                стан 0
            </span>
        </>
    );
};

const EditGraphView: React.FC<{ graph: EditGraph; target: EditGraphTarget }> = ({ graph, target }) => {
    const { nodes, edges, laneCount, baseRow, rowColors } = graph;
    const r = GEO.nodeRadius;
    const width = graphWidth(laneCount);
    const height = GEO.padY * 2 + (nodes.length + 1) * GEO.rowHeight;
    const x0 = nodeX(0, laneCount);
    /** Solid part of the main line reaches above the topmost possible dot. */
    const mainTop = nodeY(0) - GEO.rowHeight / 2 - 6;
    const nodeById = new Map(nodes.map((node) => [node.edit.edit_id, node]));

    const contentSegment = CONTENT_TYPE_TO_SEGMENT[target.contentType] ?? target.contentType;

    return (
        <div className="max-h-[62vh] overflow-auto rounded-lg border border-border bg-muted/20">
            <div className="relative mx-auto" style={{ width, height }}>
                <svg
                    className="pointer-events-none absolute inset-0"
                    width={width}
                    height={height}
                    aria-hidden="true"
                >
                    {/* Main line: starts at the base node and runs to the present. */}
                    <line
                        x1={x0}
                        y1={nodeY(baseRow) - r}
                        x2={x0}
                        y2={mainTop}
                        stroke="var(--muted-foreground)"
                        strokeOpacity={0.45}
                        strokeWidth={3}
                        strokeLinecap="round"
                    />
                    <FadeLine x={x0} fromY={mainTop} toY={GEO.padY * 0.3} color="var(--muted-foreground)" width={3} />

                    {/* Branches: each edit leaves main at its start point and
                        climbs its lane, avatar threaded at the vertical
                        middle. Accepted edits turn back into main at their own
                        row; not-accepted ones stop on their lane (marked with
                        a stop dot below). Accepted keep their group color;
                        not-accepted are 70% gray + 30% group color — the
                        stroke attribute is the plain-gray fallback for
                        browsers without color-mix(). */}
                    {edges.map((edge) => {
                        const child = nodeById.get(edge.fromId);
                        if (!child) return null;
                        const { startD, endD } = branchPathsD(edge, laneCount, child.avatarY, child.isTrunk);
                        const groupColor = GROUP_COLORS[edge.group];
                        const color = child.isTrunk ? groupColor : 'var(--muted-foreground)';
                        const mixed = child.isTrunk
                            ? undefined
                            : `color-mix(in srgb, var(--muted-foreground) 70%, ${groupColor} 30%)`;
                        const opacity = child.isTrunk ? 0.65 : 0.5;
                        const strokeStyle = mixed ? { stroke: mixed } : undefined;
                        return (
                            <g key={`${edge.fromId}-${edge.toId}`}>
                                <path
                                    d={startD}
                                    fill="none"
                                    stroke={color}
                                    style={strokeStyle}
                                    strokeOpacity={opacity}
                                    strokeWidth={2.5}
                                    strokeLinecap="round"
                                />
                                <path
                                    d={endD}
                                    fill="none"
                                    stroke={color}
                                    style={strokeStyle}
                                    strokeOpacity={opacity}
                                    strokeWidth={2.5}
                                    strokeLinecap="round"
                                />
                            </g>
                        );
                    })}

                </svg>

                {/* Row dots on main: one per row where a branch actually
                    touches main (a merged edit's end or a child's start),
                    small and conic-multicolor when several share the point.
                    Rows where only a stopped branch ends get no main dot. */}
                {nodes.map((node) => {
                    const colors = [...new Set(rowColors[node.row] ?? [])];
                    if (colors.length === 0) return null;
                    const background = colors.length === 1
                        ? GROUP_COLORS[colors[0]]
                        : `conic-gradient(${colors
                            .map((c, i) => `${GROUP_COLORS[c]} ${(i * 360) / colors.length}deg ${((i + 1) * 360) / colors.length}deg`)
                            .join(', ')})`;
                    return (
                        <div
                            key={`dot-${node.edit.edit_id}`}
                            className="absolute rounded-full"
                            style={{
                                left: x0 - GEO.dotRadius,
                                top: nodeY(node.row) - GEO.dotRadius,
                                width: GEO.dotRadius * 2,
                                height: GEO.dotRadius * 2,
                                background,
                                boxShadow: '0 0 0 1.5px var(--background)',
                            }}
                        />
                    );
                })}

                {/* Stop dots: a not-merged branch climbs to its own row center
                    and just ends there — no turn back to main. The dot marks
                    the stop, in the same 70/30 gray-group mix as the branch
                    (backgroundColor is the fallback without color-mix()). */}
                {edges.map((edge) => {
                    const child = nodeById.get(edge.fromId);
                    if (!child || child.isTrunk) return null;
                    const x = nodeX(edge.fromLane, laneCount);
                    const y = nodeY(edge.fromRow);
                    return (
                        <div
                            key={`stop-${edge.fromId}`}
                            className="absolute rounded-full"
                            style={{
                                left: x - GEO.dotRadius,
                                top: y - GEO.dotRadius,
                                width: GEO.dotRadius * 2,
                                height: GEO.dotRadius * 2,
                                backgroundColor: 'var(--muted-foreground)',
                                background: `color-mix(in srgb, var(--muted-foreground) 70%, ${GROUP_COLORS[edge.group]} 30%)`,
                                boxShadow: '0 0 0 1.5px var(--background)',
                            }}
                        />
                    );
                })}

                <BaseNodeView row={baseRow} laneCount={laneCount} href={`/${contentSegment}/${target.slug}`} />
                {nodes.map((node) => (
                    <EditNodeView key={node.edit.edit_id} node={node} laneCount={laneCount} />
                ))}
            </div>
        </div>
    );
};

const EditGraphLegend: React.FC<{ groups: FieldGroup[] }> = ({ groups }) => (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
            <span className="h-[3px] w-4 rounded-full bg-muted-foreground/50" />
            Main — лінія контенту
        </span>
        <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-muted-foreground/70" />
            точка початку/кінця гілки
        </span>
        <span className="inline-flex items-center gap-1.5">
            <span className="h-[3px] w-4 rounded-full bg-muted-foreground/70" />
            гілка влита
        </span>
        <span className="inline-flex items-center gap-1.5">
            <span className="h-[3px] w-4 rounded-full bg-muted-foreground/40" />
            гілка не влита
        </span>
        {groups.map((group) => (
            <span key={group} className="inline-flex items-center gap-1.5">
                <span
                    className="size-2.5 rounded-full"
                    style={{ background: GROUP_COLORS[group] }}
                />
                {GROUP_LABELS[group]}
            </span>
        ))}
        <span className="inline-flex items-center gap-1">
            <StatusIcon status="pending" className={cn('size-3', STATUS_TEXT_CLASSES.pending)} />
            відкрита гілка
        </span>
        <span className="inline-flex items-center gap-1">
            <StatusIcon status="closed" className={cn('size-3', STATUS_TEXT_CLASSES.closed)} />
            закрита гілка
        </span>
        <span className="inline-flex items-center gap-1">
            <StatusIcon status="denied" className={cn('size-3', STATUS_TEXT_CLASSES.denied)} />
            відхилено
        </span>
    </div>
);

interface LoadState {
    status: 'loading' | 'error' | 'ready';
    graph: EditGraph | null;
    error: string | null;
    truncated: boolean;
    total: number;
    contentTitle: string;
    /** Target the state was loaded for; guards against stale flashes. */
    key: string | null;
}

export const EditGraphDialog: React.FC<EditGraphDialogProps> = ({ target, onClose }) => {
    const targetKey = target ? `${target.contentType}:${target.slug}` : null;
    const [state, setState] = useState<LoadState>({
        status: 'loading',
        graph: null,
        error: null,
        truncated: false,
        total: 0,
        contentTitle: '',
        key: null,
    });
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        if (!target || !targetKey) return;
        let cancelled = false;

        setState((previous) => ({ ...previous, status: 'loading', error: null, graph: null, key: targetKey }));

        fetchContentEdits(target.contentType, target.slug)
            .then((result) => {
                if (cancelled) return;
                setState({
                    status: 'ready',
                    graph: buildEditGraph(result.edits),
                    error: null,
                    truncated: result.truncated,
                    total: result.total,
                    contentTitle: getContentTitle(result.edits[0], target.slug),
                    key: targetKey,
                });
            })
            .catch((error: unknown) => {
                if (cancelled) return;
                setState((previous) => ({
                    ...previous,
                    status: 'error',
                    graph: null,
                    error: error instanceof Error ? error.message : 'Не вдалося завантажити правки',
                    key: targetKey,
                }));
            });

        return () => {
            cancelled = true;
        };
    }, [target, targetKey, reloadKey]);

    // A state loaded for another target must not flash while the new one loads.
    const visibleState: LoadState = state.key === targetKey
        ? state
        : { ...state, status: 'loading', graph: null, error: null };

    const editCountLabel = (count: number): string =>
        `${count} ${getDeclensionWord(count, ['правка', 'правки', 'правок'])}`;

    const contentWidth = visibleState.graph
        ? graphWidth(visibleState.graph.laneCount)
        : 0;

    return (
        <Dialog open={target !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
            <DialogContent
                className="z-[80] gap-3 p-4"
                style={{ maxWidth: `min(${Math.max(480, contentWidth + 56)}px, calc(100vw - 2rem), 672px)` }}
            >
                <DialogHeader>
                    <DialogTitle>Граф правок</DialogTitle>
                    <DialogDescription>
                        {visibleState.status === 'ready' && visibleState.contentTitle
                            ? `${visibleState.contentTitle} · ${editCountLabel(visibleState.total)}`
                            : 'Лінії та гілки правок цього твору'}
                    </DialogDescription>
                </DialogHeader>

                {visibleState.status === 'loading' && (
                    <div className="flex h-48 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
                        <LoaderCircle className="size-6 animate-spin" />
                        Завантаження правок…
                    </div>
                )}

                {visibleState.status === 'error' && (
                    <div className="flex h-48 flex-col items-center justify-center gap-3 text-sm">
                        <p className="text-destructive">{visibleState.error}</p>
                        <Button variant="outline" size="sm" onClick={() => setReloadKey((key) => key + 1)}>
                            Спробувати ще раз
                        </Button>
                    </div>
                )}

                {visibleState.status === 'ready' && visibleState.graph && target && (
                    <>
                        {visibleState.graph.nodes.length === 0 ? (
                            <div className="flex h-32 items-center justify-center text-sm text-muted-foreground">
                                Правок ще немає
                            </div>
                        ) : (
                            <>
                                <EditGraphLegend groups={visibleState.graph.presentGroups} />
                                <EditGraphView graph={visibleState.graph} target={target} />
                                {visibleState.truncated && (
                                    <p className="text-xs text-muted-foreground">
                                        Показано останні {editCountLabel(visibleState.graph.nodes.length)} — решта не влізла в ліміт завантаження.
                                    </p>
                                )}
                            </>
                        )}
                    </>
                )}
            </DialogContent>
        </Dialog>
    );
};
