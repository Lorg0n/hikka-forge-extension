import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, CircleCheck, Database, Search, X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import Image from '@/components/ui/image';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchContentEdits, type EditStatus } from '@/services/editService';
import {
    BASE_ID,
    GEO,
    getFieldGroup,
    getGroupColor,
    getGroupLabel,
    buildEditGraph,
    getEditLineage,
    matchingGroups,
    branchPathsD,
    branchStops,
    groupDotOffsets,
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
    onSelect: (id: number | null) => void;
}

const STATUS_LABELS: Record<string, string> = {
    accepted: 'Прийнято',
    pending: 'На розгляді',
    denied: 'Відхилено модератором',
    closed: 'Закрито автором',
};

const STATUS_TEXT_CLASSES: Record<string, string> = {
    pending: 'forge-history-pending',
    accepted: 'forge-history-accepted',
    denied: 'forge-history-denied',
    closed: 'forge-history-closed',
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

const getFieldLabel = (field: string): string => {
    const group = getFieldGroup(field);
    return group === 'other' ? field : getGroupLabel(group);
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

const EditNodeView: React.FC<{
    node: EditGraphNode;
    leftLane: number;
    selected: boolean;
    dimmed: boolean;
    matched: FieldGroup[];
    active: boolean;
    onSelect: () => void;
    onPreview: (id: number | null) => void;
    onFocusNode: (id: number | null) => void;
}> = ({ node, leftLane, selected, dimmed, matched, active, onSelect, onPreview, onFocusNode }) => {
    const { edit, groups, lane } = node;
    const x = nodeX(lane, leftLane);
    const y = nodeY(node.row);
    const offsets = groupDotOffsets(groups.length);
    const height = Math.max(32, offsets[0] * 2 + 14);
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
            <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                data-edit-graph-node={edit.edit_id}
                data-active={active}
                aria-label={tooltip}
                aria-pressed={selected}
                onClick={onSelect}
                onPointerEnter={() => onPreview(edit.edit_id)}
                onPointerLeave={() => onPreview(null)}
                onFocus={() => onFocusNode(edit.edit_id)}
                onBlur={() => onFocusNode(null)}
                title={tooltip}
                className={cn("forge-history-node", dimmed && "forge-history-dimmed")}
                style={{ left: x - 12, top: y - height / 2, width: 24, height }}
            >
                {(edit.status === "closed" || edit.status === "denied") && (
                    <span className={cn("forge-history-end", STATUS_TEXT_CLASSES[edit.status])}
                        style={{ top: height / 2 - offsets[0] - (edit.status === "closed" ? GEO.commitStep + 7 : 25) }}>
                        <StatusIcon status={edit.status} />
                    </span>
                )}
                {groups.map((group, index) => (
                    <span key={group} className="forge-history-dot" data-match={matched.includes(group)} title={getGroupLabel(group)}
                        style={{ background: matched.includes(group) ? getGroupColor(group) : undefined, width: GEO.dotSize, height: GEO.dotSize, top: height / 2 + offsets[index] }} />
                ))}
            </Button>
        </>
    );
};

const StateNodeView: React.FC<{ x: number; y: number; href: string; current?: boolean }> = ({ x, y, href, current }) => {
    const Icon = current ? CircleCheck : Database;
    return (
        <a
            href={href}
            aria-label={current ? 'Поточний стан твору' : 'Початковий стан твору'}
            className="forge-history-node"
            style={{ left: x - GEO.nodeRadius, top: y - GEO.nodeRadius, width: GEO.nodeSize, height: GEO.nodeSize }}
        >
            <span className={cn('forge-history-base-node', current && 'forge-history-current-node')}>
                <Icon className="forge-history-icon" aria-hidden="true" />
            </span>
        </a>
    );
};

const compactFields = (fields: string[], matched?: FieldGroup[]) => {
    const shown = matched?.length ? fields.filter(field => matched.includes(getFieldGroup(field))) : fields;
    const hidden = fields.length - shown.length;
    const labels = new Map<string, string[]>();
    for (const field of shown) {
        const [kind, language] = getFieldGroup(field).split(':');
        if (!language || language === 'original') {
            labels.set(getFieldLabel(field), []);
            continue;
        }
        const label = kind === 'title' ? 'Назва' : 'Опис';
        const languages = labels.get(label) ?? [];
        languages.push(language.toUpperCase());
        labels.set(label, languages);
    }
    const title = [...labels].map(([label, languages]) =>
        languages.length ? `${label} ${languages.join('/')}` : label,
    ).join(', ') || 'Правка';
    return hidden ? `${title} +${hidden}` : title;
};

const timestamp = new Intl.DateTimeFormat('uk-UA', {
    day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit',
});

const EditGraphView: React.FC<{
    graph: EditGraph;
    target: EditGraphTarget;
    visible: boolean;
    selectedId: number | null;
    onSelect: (id: number | null) => void;
}> = ({ graph, target, visible, selectedId, onSelect }) => {
    const { nodes, edges, leftLane, rightLane, baseRow } = graph;
    const viewport = useRef<HTMLDivElement>(null);
    const [previewId, setPreviewId] = useState<number | null>(null);
    const gradientPrefix = React.useId();
    const previewTimer = useRef<number | undefined>(undefined);
    const cancelPreview = () => {
        window.clearTimeout(previewTimer.current);
        setPreviewId(null);
    };
    const schedulePreview = (id: number | null) => {
        window.clearTimeout(previewTimer.current);
        if (selectedId !== null) return;
        previewTimer.current = window.setTimeout(() => setPreviewId(id), id === null ? 150 : 100);
    };
    useEffect(() => {
        if (!visible || selectedId !== null) cancelPreview();
        return () => window.clearTimeout(previewTimer.current);
    }, [visible, selectedId]);
    const [focusedId, setFocusedId] = useState<number | null>(null);
    const [groupFilter, setGroupFilter] = useState<FieldGroup[]>([]);
    const [statusFilter, setStatusFilter] = useState<EditStatus[]>([]);
    const [query, setQuery] = useState('');
    const [searchOpen, setSearchOpen] = useState(false);
    const [viewportWidth, setViewportWidth] = useState(0);
    const revealedOnOpen = useRef(false);
    const labelX = graphWidth(leftLane, rightLane);
    const width = Math.max(viewportWidth, labelX + 210);
    const zoom = viewportWidth > 0 ? Math.max(0.87, viewportWidth / width) : 1;
    const mainX = nodeX(0, leftLane);
    // Compact merges can sit half a row above the first commit.
    const firstRow = edges.reduce((row, edge) => Math.min(row, edge.mergeRow ?? row), 0);
    const mainTop = nodeY(firstRow) - GEO.commitStep;
    const baseY = nodeY(baseRow) - GEO.rowHeight / 2 + GEO.commitStep;
    const height = baseY + GEO.padY - GEO.commitStep;
    const nodeById = new Map(nodes.map((node) => [node.edit.edit_id, node]));
    const filtering = groupFilter.length > 0 || statusFilter.length > 0;
    const matches = new Map(nodes.map(node => [node.edit.edit_id, matchingGroups(node, groupFilter, statusFilter)]));
    const matchingNodes = nodes.filter(node => matches.get(node.edit.edit_id)?.length);
    const activeId = selectedId ?? previewId ?? focusedId;
    const lineage = filtering || activeId === null ? null : getEditLineage(nodeById, activeId);
    const isDimmed = (id: number) => filtering ? !matches.get(id)?.length : !!lineage && !lineage.has(id);
    const drag = useRef<{ id: number; x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
    const statuses = [...new Set(nodes.map(({ edit }) => edit.status))];
    const searchTerm = query.trim().toLocaleLowerCase('uk-UA');
    const results = searchTerm ? matchingNodes.filter(({ edit, fields }) => [
        `#${edit.edit_id}`, edit.author?.username ?? '', edit.description ?? '',
        getStatusLabel(edit.status), ...fields.map(getFieldLabel), ...fields,
    ].some((value) => value.toLocaleLowerCase('uk-UA').includes(searchTerm))).slice(0, 8) : [];
    const contentSegment = CONTENT_TYPE_TO_SEGMENT[target.contentType] ?? target.contentType;
    const contentHref = `/${contentSegment}/${target.slug}`;

    const selectSearchResult = (node: EditGraphNode) => {
        onSelect(node.edit.edit_id);
        setSearchOpen(false);
        const element = viewport.current;
        const marker = element?.querySelector<HTMLElement>(`[data-edit-graph-node="${node.edit.edit_id}"]`);
        if (!element || !marker) return;
        const frame = element.getBoundingClientRect();
        const bounds = marker.getBoundingClientRect();
        element.scrollTo({
            top: element.scrollTop + bounds.top - frame.top + (bounds.height - element.clientHeight) / 2,
            left: element.scrollLeft + bounds.left - frame.left - element.clientLeft + (bounds.width - element.clientWidth) / 2,
        });
        marker.focus({ preventScroll: true });
    };

    useLayoutEffect(() => {
        const element = viewport.current;
        if (!visible || !element) return;
        const updateBounds = () => setViewportWidth(element.clientWidth);
        updateBounds();
        const observer = new ResizeObserver(updateBounds);
        observer.observe(element);
        return () => observer.disconnect();
    }, [visible]);

    useLayoutEffect(() => {
        if (!visible) {
            revealedOnOpen.current = false;
            return;
        }
        const element = viewport.current;
        if (!element || viewportWidth === 0 || revealedOnOpen.current) return;
        revealedOnOpen.current = true;

        // Reveal a selection remembered from the list when opening the graph.
        const node = element.querySelector<HTMLElement>(`[data-edit-graph-node="${selectedId}"]`);
        if (!node) return;
        const bounds = node.getBoundingClientRect();
        const frame = element.getBoundingClientRect();
        if (bounds.top < frame.top || bounds.bottom > frame.bottom) {
            element.scrollTo({
                top: element.scrollTop + bounds.top - frame.top + (bounds.height - element.clientHeight) / 2,
            });
        }
    }, [visible, selectedId, viewportWidth]);

    useEffect(() => {
        if (!visible) return;
        const escape = (event: KeyboardEvent) => {
            const hasSearchResults = searchOpen && Boolean(searchTerm);
            if (event.key !== 'Escape' || (!hasSearchResults && selectedId === null && previewId === null && focusedId === null)) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (hasSearchResults) {
                setSearchOpen(false);
                return;
            }
            cancelPreview();
            setFocusedId(null);
            onSelect(null);
        };
        window.addEventListener('keydown', escape, true);
        return () => window.removeEventListener('keydown', escape, true);
    }, [visible, searchOpen, searchTerm, selectedId, previewId, focusedId, onSelect]);

    const clearSelection = () => {
        cancelPreview();
        setFocusedId(null);
        onSelect(null);
    };

    const toggleSelection = (id: number) => {
        if (selectedId === id) clearSelection();
        else onSelect(id);
    };

    const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
        const start = drag.current;
        if (start?.id !== event.pointerId) return;
        drag.current = null;
        const element = event.currentTarget;
        const tapRadius = event.pointerType === 'mouse' ? 4 : 8;
        if (event.type === 'pointerup' && event.button === 0 && !start.moved &&
            element.scrollLeft === start.left && element.scrollTop === start.top &&
            Math.hypot(event.clientX - start.x, event.clientY - start.y) < tapRadius) clearSelection();
        delete element.dataset.dragging;
    };

    // Adjacent branches share a junction. Keep it visible if either branch is visible.
    const conflicts = new Set<number>();
    const junctions = new Map<number, boolean>();
    for (const edge of edges) {
        if (edge.mergeRow !== undefined && nodeById.get(edge.fromId)?.intervening.size) conflicts.add(edge.mergeRow);
        const visibleBranch = !isDimmed(edge.fromId);
        if (edge.toLane === 0) junctions.set(edge.toRow, visibleBranch || !!junctions.get(edge.toRow));
        if (edge.mergeRow !== undefined) junctions.set(edge.mergeRow, visibleBranch || !!junctions.get(edge.mergeRow));
    }
    const orderedEdges = [
        ...edges.filter((edge) => edge.fromId !== activeId),
        ...edges.filter((edge) => edge.fromId === activeId),
    ];

    return (
        <div className="forge-history-stage">
            <div className="forge-history-search" onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setSearchOpen(false);
            }} onKeyDown={(event) => {
                if (event.key === 'Escape' && searchOpen) {
                    event.stopPropagation();
                    setSearchOpen(false);
                }
            }}>
                <div className="forge-history-search-field">
                    <Search className="forge-history-icon" aria-hidden="true" />
                    <Input type="search" aria-label="Пошук у графі" placeholder="Пошук у графі…"
                        value={query} onFocus={() => setSearchOpen(true)} onChange={(event) => {
                            setQuery(event.target.value);
                            setSearchOpen(true);
                        }} onKeyDown={(event) => {
                            if (event.key === 'Enter' && searchOpen && results[0]) {
                                event.preventDefault();
                                selectSearchResult(results[0]);
                            }
                        }} />
                    {query && <Button type="button" variant="ghost" size="icon-xs" className="forge-history-search-clear" aria-label="Очистити пошук"
                        onClick={() => setQuery('')}><X className="forge-history-icon" /></Button>}
                </div>
                {searchOpen && searchTerm && (
                    <div className="forge-history-search-results" aria-label="Результати пошуку">
                        {results.length === 0 && <p className="forge-history-hint" role="status">Нічого не знайдено</p>}
                        {results.map((node) => (
                            <Button key={node.edit.edit_id} type="button" variant="ghost" size="sm" className="forge-history-search-result"
                                onClick={() => selectSearchResult(node)}>
                                <span>{node.edit.author?.username ?? 'Невідомий автор'} · #{node.edit.edit_id}</span>
                                <span className="forge-history-hint">{[getStatusLabel(node.edit.status), ...node.fields.map(getFieldLabel)].join(' · ')}</span>
                            </Button>
                        ))}
                    </div>
                )}
            </div>
            <div ref={viewport} className="forge-history-viewport"
                tabIndex={0} role="region" aria-label="Граф правок" onPointerLeave={() => schedulePreview(null)}
                onPointerDown={(event) => {
                    const mouse = event.pointerType === 'mouse';
                    if (!event.isPrimary || (event.button !== 0 && !(mouse && event.button === 1)) ||
                        !(event.target instanceof Element) || event.target.closest('button, a, .forge-history-edge-hit')) return;
                    const element = event.currentTarget;
                    const rect = element.getBoundingClientRect();
                    const x = event.clientX - rect.left - element.clientLeft;
                    const y = event.clientY - rect.top - element.clientTop;
                    if (x < 0 || y < 0 || x >= element.clientWidth || y >= element.clientHeight) return;

                    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, left: element.scrollLeft, top: element.scrollTop, moved: false };
                    if (mouse) {
                        event.preventDefault();
                        element.dataset.dragging = '';
                        element.setPointerCapture(event.pointerId);
                    }
                }}
                onPointerMove={(event) => {
                    const start = drag.current;
                    if (start?.id !== event.pointerId) return;
                    const mouse = event.pointerType === 'mouse';
                    if (!start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < (mouse ? 4 : 8)) return;
                    start.moved = true;
                    if (mouse) {
                        event.currentTarget.scrollTo(start.left + start.x - event.clientX, start.top + start.y - event.clientY);
                    }
                }}
                onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
                <div className="forge-history-canvas" data-filtered={filtering} style={{ width, height, zoom }}>
                    <svg className="forge-history-lines" width={width} height={height} aria-label="Зв’язки між правками">
                        <line x1={mainX} y1={baseY} x2={mainX} y2={mainTop}
                            stroke="var(--muted-foreground)" strokeOpacity={0.45} strokeWidth={4} />
                        {orderedEdges.map((edge) => {
                            const child = nodeById.get(edge.fromId);
                            if (!child) return null;
                            const active = edge.fromId === activeId;
                            const path = branchPathsD(edge, leftLane);
                            const gradientId = `${gradientPrefix}-edit-${edge.fromId}`;
                            const colors = matches.get(edge.fromId) ?? [];
                            const multi = colors.length > 1;
                            const center = nodeY(edge.fromRow);
                            return (
                                <g key={edge.fromId} data-active={active} className={isDimmed(edge.fromId) ? "forge-history-dimmed" : undefined}>
                                    {multi && (
                                        <linearGradient id={gradientId} gradientUnits="userSpaceOnUse"
                                            x1={0} x2={0} y1={center + edge.dotExtent} y2={center - edge.dotExtent}>
                                            {branchStops(child.groups).map(stop => (
                                                <stop key={stop.group} offset={stop.offset} stopColor={colors.includes(stop.group) ? stop.color : "var(--muted-foreground)"} />
                                            ))}
                                        </linearGradient>
                                    )}
                                    <path d={path} fill="none" className="forge-history-branch"
                                        stroke={multi ? `url(#${gradientId})` : colors.length ? getGroupColor(colors[0]) : "var(--muted-foreground)"}
                                        strokeDasharray={child.edit.status === 'pending' ? '5 4' : undefined}
                                        strokeWidth={active ? 3.5 : 3} strokeLinejoin="round" />
                                    <path className="forge-history-edge-hit" d={path}
                                        fill="none" stroke="transparent" strokeWidth={14} role="button" tabIndex={0}
                                        aria-pressed={edge.fromId === selectedId}
                                        aria-label={`Гілка правки #${edge.fromId} · ${child.edit.author?.username ?? ''}`}
                                        onPointerEnter={() => schedulePreview(edge.fromId)} onPointerLeave={() => schedulePreview(null)}
                                        onClick={() => toggleSelection(edge.fromId)}
                                        onKeyDown={(event) => {
                                            if (event.key === 'Enter' || event.key === ' ') {
                                                event.preventDefault();
                                                toggleSelection(edge.fromId);
                                            }
                                        }} />
                                </g>
                            );
                        })}
                        {Array.from(junctions, ([row, highlighted]) => conflicts.has(row) ? (
                            <rect key={row} width={11} height={11} x={-5.5} y={-5.5}
                                transform={`translate(${mainX} ${nodeY(row)}) rotate(45)`} fill="#fbbf24"
                                className={highlighted ? undefined : "forge-history-dimmed"} />
                        ) : (
                            <circle key={row} cx={mainX} cy={nodeY(row)} r={GEO.dotSize / 2} fill="var(--muted-foreground)"
                                className={highlighted ? undefined : "forge-history-dimmed"} />
                        ))}
                    </svg>
                    <span className="forge-history-ref" style={{ left: labelX, top: mainTop }}>main</span>
                    <span className="forge-history-ref" style={{ left: labelX, top: baseY }}>Початковий стан</span>
                    {nodes.map(({ edit, row, mergeRow, fields, fieldParents, parentIds, intervening }) => (
                        <React.Fragment key={edit.edit_id}>
                            <div className={cn("forge-history-commit", isDimmed(edit.edit_id) && "forge-history-dimmed")}
                                style={{ left: labelX, top: nodeY(row) }} data-selected={selectedId === edit.edit_id} data-active={activeId === edit.edit_id}
                                onPointerEnter={() => schedulePreview(edit.edit_id)} onPointerLeave={() => schedulePreview(null)}
                                onFocus={() => setFocusedId(edit.edit_id)} onBlur={() => setFocusedId(null)}>
                                <a className="forge-history-commit-title" href={`/edit/${edit.edit_id}`}>
                                    <strong title={fields.map(getFieldLabel).join(', ')}>{compactFields(fields, matches.get(edit.edit_id))}</strong>
                                    <code>#{edit.edit_id}</code>
                                    <ArrowUpRight size={14} aria-hidden="true" />
                                </a>
                                <div className="forge-history-commit-meta">
                                    {edit.author?.username
                                        ? <a className="forge-history-byline" href={`/u/${encodeURIComponent(edit.author.username)}`}>
                                            {edit.author.avatar && <Image src={edit.author.avatar} alt="" loading="lazy" className="forge-history-avatar-image" />}
                                            <span>{edit.author.username}</span>
                                        </a>
                                        : <span>Невідомий автор</span>}
                                    <time dateTime={new Date(edit.created * 1000).toISOString()}>{timestamp.format(edit.created * 1000)}</time>
                                </div>
                                <div className="forge-history-commit-meta">
                                    <span className={cn("forge-history-result", STATUS_TEXT_CLASSES[edit.status])}>
                                        <StatusIcon status={edit.status} />{getStatusLabel(edit.status)}
                                    </span>
                                    {edit.updated > edit.created && <time title="Оновлено" dateTime={new Date(edit.updated * 1000).toISOString()}>
                                        ↻ {timestamp.format(edit.updated * 1000)}
                                    </time>}
                                </div>
                                {parentIds[0] !== BASE_ID && (
                                    <div className="forge-history-sources" aria-label="Останні прийняті правки на момент створення">
                                        {parentIds.map(id => {
                                            const sourceFields = fields.filter(field => fieldParents[field] === id);
                                            const label = `Остання прийнята правка на момент створення · ${sourceFields.map(getFieldLabel).join(', ')} · #${id}`;
                                            return (
                                                <a key={id} title={label} aria-label={label} href={`/edit/${id}`}>
                                                    {sourceFields.map(field => (
                                                        <span key={field} className="forge-history-swatch"
                                                            style={{ background: matches.get(edit.edit_id)?.includes(getFieldGroup(field)) ? getGroupColor(getFieldGroup(field)) : "var(--muted-foreground)" }} />
                                                    ))}
                                                    На час створення #{id}
                                                </a>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                            {mergeRow !== undefined && (
                                <a className={cn("forge-history-commit", isDimmed(edit.edit_id) && "forge-history-dimmed")}
                                    onPointerEnter={() => schedulePreview(edit.edit_id)} onPointerLeave={() => schedulePreview(null)}
                                    data-active={activeId === edit.edit_id} style={{ left: labelX, top: nodeY(mergeRow) }} href={`/edit/${edit.edit_id}`}>
                                    <span className="forge-history-commit-title">Ймовірне злиття #{edit.edit_id}</span>
                                    {intervening.size > 0 && (
                                        <span className="forge-history-commit-meta" style={{ color: "#fbbf24" }}>
                                            Під час розгляду змінено · {Array.from(intervening,
                                                ([field, id]) => `${getFieldLabel(field)} (#${id})`).join(", ")}
                                        </span>
                                    )}
                                    <span className="forge-history-commit-meta">Оновлено {timestamp.format(edit.updated * 1000)}</span>
                                </a>
                            )}
                        </React.Fragment>
                    ))}
                    <StateNodeView x={mainX} y={baseY} href={contentHref} />
                    <StateNodeView x={mainX} y={mainTop} href={contentHref} current />
                    {nodes.map((node) => (
                        <EditNodeView key={node.edit.edit_id} node={node} leftLane={leftLane}
                            matched={matches.get(node.edit.edit_id) ?? []} active={activeId === node.edit.edit_id}
                            dimmed={isDimmed(node.edit.edit_id)} selected={node.edit.edit_id === selectedId} onSelect={() => toggleSelection(node.edit.edit_id)}
                            onPreview={schedulePreview} onFocusNode={setFocusedId} />
                    ))}
                </div>
            </div>
            <div className="forge-history-legend">
                {filtering && (
                    <div className="forge-history-filter-summary">
                        <span role="status">Знайдено правок: {matchingNodes.length} з {nodes.length}</span>
                        <button type="button" onClick={() => {
                            setGroupFilter([]);
                            setStatusFilter([]);
                            clearSelection();
                        }}>Скинути фільтри</button>
                    </div>
                )}
                <div className="forge-history-legend-bar" role="group" aria-label="Фільтри правок">
                    {graph.presentGroups.map((group) => (
                        <Button key={`group:${group}`} type="button" variant="ghost" size="sm" className="forge-history-legend-item" aria-pressed={groupFilter.includes(group)}
                            onClick={() => { setGroupFilter((current) => current.includes(group) ? current.filter((value) => value !== group) : [...current, group]); clearSelection(); }}>
                            <span className="forge-history-swatch" style={{ background: getGroupColor(group) }} />
                            <span className="forge-history-legend-label">{getGroupLabel(group)}</span>
                        </Button>
                    ))}
                    {statuses.map((status) => (
                        <Button key={`status:${status}`} type="button" variant="ghost" size="sm" className="forge-history-legend-item" aria-pressed={statusFilter.includes(status)}
                            onClick={() => { setStatusFilter((current) => current.includes(status) ? current.filter((value) => value !== status) : [...current, status]); clearSelection(); }}>
                            <StatusIcon status={status} className={cn('forge-history-legend-icon', STATUS_TEXT_CLASSES[status])} />
                            <span className="forge-history-legend-label">{getStatusLabel(status)}</span>
                        </Button>
                    ))}
                </div>
            </div>
        </div>
    );
};

interface LoadState {
    status: 'loading' | 'error' | 'ready';
    graph: EditGraph | null;
    error: string | null;
    truncated: boolean;
    total: number;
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
                <Skeleton role="status" aria-label="Завантаження правок"
                    className="forge-history-stage forge-history-loading animate-none" />
            )}
            {visibleState.status === 'error' && (
                <div className="forge-history-error">
                    <p className="forge-history-denied">{visibleState.error}</p>
                    <Button type="button" variant="secondary" size="sm" className="forge-history-action" onClick={() => setReloadKey((key) => key + 1)}>Спробувати ще раз</Button>
                </div>
            )}
            {visibleState.status === 'ready' && visibleState.graph && (
                visibleState.graph.nodes.length === 0 ? (
                    <p className="forge-history-empty">Правок ще немає</p>
                ) : (
                    <>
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
