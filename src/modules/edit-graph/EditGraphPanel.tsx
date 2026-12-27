import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, Database, LoaderCircle } from 'lucide-react';

import { cn } from '@/lib/utils';
import { fetchContentEdits, type EditListItem, type EditStatus } from '@/services/editService';
import {
    BASE_ID,
    GEO,
    GROUP_COLORS,
    GROUP_LABELS,
    buildEditGraph,
    branchPathsD,
    branchJunctionX,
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

interface EditGraphPanelProps {
    target: EditGraphTarget;
    visible: boolean;
    selectedId: number | null;
    onSelect: (id: number) => void;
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

const getBranchColor = (group: FieldGroup, status: EditStatus): string => {
    const fieldColor = GROUP_COLORS[group];
    if (status === 'denied') return `color-mix(in srgb, #f87171 80%, ${fieldColor})`;
    if (status === 'closed') return `color-mix(in srgb, #9ca3af 90%, ${fieldColor})`;
    return fieldColor;
};

const STATUS_TEXT_CLASSES: Record<string, string> = {
    pending: 'forge-history-pending',
    accepted: 'forge-history-accepted',
    denied: 'forge-history-denied',
    closed: 'forge-history-closed',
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
    const common = { className: cn('forge-history-icon', className), 'aria-hidden': true };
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

const EditNodeView: React.FC<{
    node: EditGraphNode;
    laneCount: number;
    selected: boolean;
    onSelect: () => void;
    onPreview: (id: number | null) => void;
    onFocusNode: (id: number | null) => void;
}> = ({ node, laneCount, selected, onSelect, onPreview, onFocusNode }) => {
    const { edit, groups, lane } = node;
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
            <button
                type="button"
                data-edit-graph-node={edit.edit_id}
                aria-label={tooltip}
                aria-pressed={selected}
                onClick={onSelect}
                onPointerEnter={() => onPreview(edit.edit_id)}
                onPointerLeave={() => onPreview(null)}
                onFocus={() => onFocusNode(edit.edit_id)}
                onBlur={() => onFocusNode(null)}
                title={tooltip}
                className="forge-history-node"
                style={{ left: x - r, top: y - r, width: GEO.nodeSize, height: GEO.nodeSize }}
            >
                <span
                    className="forge-history-node-ring"
                    style={{ background: ringBackground(groups) }}
                >
                    <span className="forge-history-avatar-frame">
                        {author?.avatar ? (
                            <img
                                src={author.avatar}
                                alt={author.username}
                                loading="lazy"
                                className="forge-history-avatar-image"
                            />
                        ) : (
                            <span className="forge-history-avatar-fallback">
                                {(author?.username ?? '?').slice(0, 1)}
                            </span>
                        )}
                    </span>
                </span>
            </button>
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
                aria-label="Початковий стан твору"
                className="forge-history-node"
                style={{ left: x - r, top: y - r, width: GEO.nodeSize, height: GEO.nodeSize }}
            >
                <span className="forge-history-base-node">
                    <Database className="forge-history-icon" />
                </span>
            </a>
            <span
                className="forge-history-base-label"
                style={{ left: x, top: y + r + 4 }}
            >
                стан 0
            </span>
        </>
    );
};

interface JunctionMember {
    node: EditGraphNode;
    distance: number;
}

const SharedJunctions: React.FC<{ graph: EditGraph; activeId: number | null }> = ({ graph, activeId }) => {
    const { nodes, edges, laneCount } = graph;
    const mainX = nodeX(0, laneCount);
    const nodeById = new Map(nodes.map((node) => [node.edit.edit_id, node]));
    const junctions = new Map<string, { row: number; side: number; members: JunctionMember[] }>();

    for (const edge of edges) {
        const node = nodeById.get(edge.fromId);
        if (!node) continue;
        const x = branchJunctionX(edge, laneCount);
        const side = Math.sign(x - mainX);
        for (const row of node.isTrunk ? [edge.toRow, edge.fromRow] : [edge.toRow]) {
            const key = `${row}:${side}`;
            const junction = junctions.get(key) ?? { row, side, members: [] };
            junction.members.push({ node, distance: Math.abs(x - mainX) });
            junctions.set(key, junction);
        }
    }

    return Array.from(junctions, ([key, { row, side, members }]) => {
        const breaks = [...new Set(members.map(({ distance }) => distance))].sort((a, b) => a - b);
        return (
            <g key={key}>
                {breaks.map((end, index) => {
                    const start = index === 0 ? 0 : breaks[index - 1];
                    const participants = members.filter(({ distance }) => distance >= end);
                    const focused = participants.find(({ node }) => node.edit.edit_id === activeId);
                    const colors = [...new Set((focused ? [focused] : participants).flatMap(({ node }) =>
                        node.groups.map((group) => getBranchColor(group, node.edit.status)),
                    ))];
                    const y = nodeY(row);
                    const x1 = mainX + side * start;
                    const x2 = mainX + side * end;
                    const dash = 6;
                    return (
                        <g key={end} opacity={activeId === null ? 0.85 : focused ? 1 : 0.25}>
                            {colors.map((color, colorIndex) => (
                                <line key={color} x1={x1} y1={y} x2={x2} y2={y}
                                    stroke={color} strokeWidth={focused ? 3.5 : 2.5}
                                    strokeDasharray={colors.length > 1 ? `${dash} ${dash * (colors.length - 1)}` : undefined}
                                    strokeDashoffset={colors.length > 1 ? -colorIndex * dash : undefined} />
                            ))}
                        </g>
                    );
                })}
            </g>
        );
    });
};

const EditGraphView: React.FC<{
    graph: EditGraph;
    target: EditGraphTarget;
    visible: boolean;
    selectedId: number | null;
    onSelect: (id: number) => void;
}> = ({ graph, target, visible, selectedId, onSelect }) => {
    const { nodes, edges, laneCount, baseRow, rowColors } = graph;
    const viewport = useRef<HTMLDivElement>(null);
    const [previewId, setPreviewId] = useState<number | null>(null);
    const [focusedId, setFocusedId] = useState<number | null>(null);
    const activeId = previewId ?? focusedId ?? selectedId;
    const width = graphWidth(laneCount);
    const height = GEO.padY * 2 + (nodes.length + 1) * GEO.rowHeight;
    const mainX = nodeX(0, laneCount);
    const mainTop = nodeY(0) - GEO.rowHeight / 2 - 6;
    const nodeById = new Map(nodes.map((node) => [node.edit.edit_id, node]));
    const selected = selectedId === null ? undefined : nodeById.get(selectedId);
    const contentSegment = CONTENT_TYPE_TO_SEGMENT[target.contentType] ?? target.contentType;

    useEffect(() => {
        if (!visible || !viewport.current) return;
        const element = viewport.current;
        const node = element.querySelector<HTMLElement>(`[data-edit-graph-node="${selectedId}"]`);
        if (node) {
            const bounds = node.getBoundingClientRect();
            const frame = element.getBoundingClientRect();
            if (bounds.top < frame.top || bounds.bottom > frame.bottom || bounds.left < frame.left || bounds.right > frame.right) {
                element.scrollTo({
                    top: element.scrollTop + bounds.top - frame.top - element.clientHeight / 2,
                    left: element.scrollLeft + bounds.left - frame.left - element.clientWidth / 2,
                });
            }
        } else {
            element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2;
        }
    }, [visible, selectedId]);

    const orderedEdges = [
        ...edges.filter((edge) => edge.fromId !== activeId),
        ...edges.filter((edge) => edge.fromId === activeId),
    ];

    return (
        <>
            <div className="forge-history-row">
                <div className="forge-history-legend">
                    {graph.presentGroups.map((group) => (
                        <span key={group} className="forge-history-legend-item">
                            <span className="forge-history-swatch" style={{ background: GROUP_COLORS[group] }} />
                            {GROUP_LABELS[group]}
                        </span>
                    ))}
                </div>
                <button type="button" className="forge-history-toggle" onClick={() => {
                    const element = viewport.current;
                    if (element) element.scrollTo({ top: element.scrollHeight, left: (element.scrollWidth - element.clientWidth) / 2 });
                }}>
                    <ArrowDownToLine className="forge-history-icon" /> До початку
                </button>
            </div>
            <details className="forge-history-hint">
                <summary className="forge-history-summary">Як читати граф</summary>
                <p className="forge-history-legend-copy">Сіра лінія — історія твору. Прийняті правки повертаються до неї. Колір гілки показує групу полів. Відхилені гілки мають червонуватий відтінок, закриті — сірий.</p>
                <div className="forge-history-legend-statuses">
                    {(['pending', 'closed', 'denied'] as const).map((status) => (
                        <span key={status} className="forge-history-status">
                            <StatusIcon status={status} className={cn('forge-history-legend-icon', STATUS_TEXT_CLASSES[status])} />
                            {getStatusLabel(status)}
                        </span>
                    ))}
                </div>
            </details>
            <div ref={viewport} className="forge-history-viewport"
                tabIndex={0} role="region" aria-label="Граф правок" onPointerLeave={() => setPreviewId(null)}>
                <div className="forge-history-canvas" style={{ width, height }}>
                    <svg className="forge-history-lines" width={width} height={height} aria-hidden="true">
                        <line x1={mainX} y1={nodeY(baseRow)} x2={mainX} y2={mainTop}
                            stroke="var(--muted-foreground)" strokeOpacity={0.45} strokeWidth={3} />
                        <FadeLine x={mainX} fromY={mainTop} toY={GEO.padY * 0.3} color="var(--muted-foreground)" width={3} />
                        <SharedJunctions graph={graph} activeId={activeId} />
                        {orderedEdges.map((edge) => {
                            const child = nodeById.get(edge.fromId);
                            if (!child) return null;
                            const active = edge.fromId === activeId;
                            const endX = child.isTrunk ? mainX : nodeX(edge.fromLane, laneCount);
                            return (
                                <g key={edge.fromId} opacity={activeId === null ? 0.85 : active ? 1 : 0.25}>
                                    {child.groups.map((group, index) => {
                                        const offset = (index - (child.groups.length - 1) / 2) * 2.8;
                                        const path = branchPathsD(edge, laneCount, child.isTrunk, offset);
                                        return <path key={group} d={path} fill="none" stroke={getBranchColor(group, child.edit.status)}
                                            strokeWidth={child.groups.length === 1 ? (active ? 3.5 : 2.5) : 2} strokeLinecap="round" strokeLinejoin="round" />;
                                    })}
                                    {active && (
                                        <>
                                            <circle cx={mainX} cy={nodeY(edge.toRow)} r={edge.parent === 'base' ? GEO.nodeRadius + 2 : 7} fill="none" stroke="var(--foreground)" />
                                            <circle cx={endX} cy={nodeY(edge.fromRow)} r={8} fill="none" stroke="var(--foreground)" />
                                        </>
                                    )}
                                </g>
                            );
                        })}
                    </svg>
                    {nodes.map((node) => {
                        const groups = [...new Set(rowColors[node.row] ?? [])];
                        if (groups.length === 0) return null;
                        return <span key={node.row} className="forge-history-junction"
                            style={{ left: mainX, top: nodeY(node.row), background: ringBackground(groups) }} />;
                    })}
                    {nodes.filter((node) => !node.isTrunk).map((node) => (
                        <span key={node.row} title={getStatusLabel(node.edit.status)}
                            className={cn('forge-history-stop',
                                STATUS_TEXT_CLASSES[node.edit.status] ?? 'forge-history-closed')}
                            style={{ left: nodeX(node.lane, laneCount), top: nodeY(node.row),
                                borderColor: STATUS_BADGE_COLORS[node.edit.status] }}>
                            <StatusIcon status={node.edit.status} className="forge-history-stop-icon" />
                        </span>
                    ))}
                    <BaseNodeView row={baseRow} laneCount={laneCount} href={`/${contentSegment}/${target.slug}`} />
                    {nodes.map((node) => (
                        <EditNodeView key={node.edit.edit_id} node={node} laneCount={laneCount}
                            selected={node.edit.edit_id === selectedId} onSelect={() => onSelect(node.edit.edit_id)}
                            onPreview={setPreviewId} onFocusNode={setFocusedId} />
                    ))}
                </div>
            </div>
            {selected && <EditDetails node={selected} />}
        </>
    );
};

const EditDetails: React.FC<{ node: EditGraphNode }> = ({ node }) => {
    const { edit, fields, fieldParents } = node;
    const parents = new Set(Object.values(fieldParents));
    return (
        <section aria-label="Вибрана правка" className="forge-history-details">
            <div className="forge-history-row">
                <div>
                    <p className="forge-history-author">{edit.author?.username ?? 'Невідомий автор'}</p>
                    <time className="forge-history-hint" dateTime={new Date(edit.created * 1000).toISOString()}>
                        {new Date(edit.created * 1000).toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' })}
                    </time>
                </div>
                <span className={cn('forge-history-status', STATUS_TEXT_CLASSES[edit.status])}>
                    <StatusIcon status={edit.status} /> {getStatusLabel(edit.status)}
                </span>
            </div>
            <div className="forge-history-fields">
                {fields.map((field) => <span key={field} className="forge-history-field">{getFieldLabel(field)}</span>)}
            </div>
            {parents.size > 1 && (
                <details className="forge-history-hint">
                    <summary className="forge-history-summary">Імовірні джерела змін</summary>
                    <ul className="forge-history-sources">
                        {fields.map((field) => (
                            <li key={field}>
                                {getFieldLabel(field)} · {fieldParents[field] === BASE_ID ? 'стан 0' :
                                    <a className="forge-history-source-link" href={`/edit/${fieldParents[field]}`}>#{fieldParents[field]}</a>}
                            </li>
                        ))}
                    </ul>
                </details>
            )}
            <a className="forge-history-action" href={`/edit/${edit.edit_id}`}>Відкрити правку</a>
        </section>
    );
};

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

export const EditGraphPanel: React.FC<EditGraphPanelProps> = ({ target, visible, selectedId, onSelect }) => {
    const targetKey = `${target.contentType}:${target.slug}`;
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

    return (
        <section aria-label="Граф правок" className="forge-history-panel">
            {visibleState.status === 'loading' && (
                <div role="status" className="forge-history-loading">
                    <LoaderCircle className="forge-history-loader" /> Завантаження правок…
                </div>
            )}
            {visibleState.status === 'error' && (
                <div className="forge-history-error">
                    <p className="forge-history-denied">{visibleState.error}</p>
                    <button type="button" className="forge-history-action" onClick={() => setReloadKey((key) => key + 1)}>Спробувати ще раз</button>
                </div>
            )}
            {visibleState.status === 'ready' && visibleState.graph && (
                visibleState.graph.nodes.length === 0 ? (
                    <p className="forge-history-empty">Правок ще немає</p>
                ) : (
                    <>
                        <p className="forge-history-hint">{visibleState.contentTitle} · {editCountLabel(visibleState.total)}</p>
                        <EditGraphView graph={visibleState.graph} target={target} visible={visible} selectedId={selectedId} onSelect={onSelect} />
                        {visibleState.truncated && (
                            <p className="forge-history-hint">
                                Показано останні {editCountLabel(visibleState.graph.nodes.length)} із {visibleState.total}.
                            </p>
                        )}
                    </>
                )
            )}
        </section>
    );
};
