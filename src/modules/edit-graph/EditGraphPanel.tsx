import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, CircleCheck, Database, Search, X } from 'lucide-react';

import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardFooter, CardHeader } from '@/components/ui/card';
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
    branchPathsD,
    branchJunctionX,
    graphWidth,
    nodeX,
    nodeY,
    positionEditCard,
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
    denied: 'Відхилено',
    closed: 'Закрито',
};

const STATUS_BADGE_COLORS: Record<string, string> = {
    pending: 'var(--warning)',
    denied: 'var(--forge-history-denied-color)',
    closed: 'var(--muted-foreground)',
};

const getBranchColor = (group: FieldGroup, status: EditStatus): string => {
    const fieldColor = getGroupColor(group);
    if (status === 'denied') return STATUS_BADGE_COLORS.denied;
    if (status === 'closed') return `color-mix(in srgb, #9ca3af 90%, ${fieldColor})`;
    return fieldColor;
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

const ringBackground = (groups: FieldGroup[]): string => {
    if (groups.length === 1) return getGroupColor(groups[0]);
    const slice = 360 / groups.length;
    const stops = groups
        .map((group, index) => `${getGroupColor(group)} ${index * slice}deg ${(index + 1) * slice}deg`)
        .join(', ');
    return `conic-gradient(${stops})`;
};

const EditNodeView: React.FC<{
    node: EditGraphNode;
    leftLane: number;
    selected: boolean;
    dimmed: boolean;
    onSelect: () => void;
    onPreview: (id: number | null) => void;
    onFocusNode: (id: number | null) => void;
}> = ({ node, leftLane, selected, dimmed, onSelect, onPreview, onFocusNode }) => {
    const { edit, groups, lane } = node;
    const x = nodeX(lane, leftLane);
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
            <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                data-edit-graph-node={edit.edit_id}
                aria-label={tooltip}
                aria-pressed={selected}
                onClick={onSelect}
                onPointerEnter={() => onPreview(edit.edit_id)}
                onPointerLeave={() => onPreview(null)}
                onFocus={() => onFocusNode(edit.edit_id)}
                onBlur={() => onFocusNode(null)}
                title={tooltip}
                className={cn("forge-history-node", dimmed && "forge-history-dimmed")}
                style={{ left: x - r, top: y - r, width: GEO.nodeSize, height: GEO.nodeSize }}
            >
                <span
                    className="forge-history-node-ring"
                    style={{ background: ringBackground(groups) }}
                >
                    <span className="forge-history-avatar-frame">
                        {author?.avatar ? (
                            <Image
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

interface JunctionMember {
    node: EditGraphNode;
    distance: number;
}

const SharedJunctions: React.FC<{
    graph: EditGraph;
    activeId: number | null;
    isDimmed: (id: number) => boolean;
    onSelect: (nodes: EditGraphNode[], event: React.MouseEvent<SVGLineElement>) => void;
}> = ({ graph, activeId, isDimmed, onSelect }) => {
    const { nodes, edges, leftLane } = graph;
    const nodeById = new Map(nodes.map((node) => [node.edit.edit_id, node]));
    const junctions = new Map<string, { row: number; anchorX: number; side: number; members: JunctionMember[] }>();

    for (const edge of edges) {
        const node = nodeById.get(edge.fromId);
        if (!node) continue;
        const endpoints = [{ row: edge.toRow, lane: edge.toLane }];
        if (node.isTrunk) endpoints.push({ row: edge.fromRow, lane: 0 });
        for (const { row, lane } of endpoints) {
            if (lane === edge.fromLane) continue;
            const anchorX = nodeX(lane, leftLane);
            const x = branchJunctionX(edge, leftLane, lane);
            const side = Math.sign(x - anchorX);
            const key = `${row}:${lane}:${side}`;
            const junction = junctions.get(key) ?? { row, anchorX, side, members: [] };
            junction.members.push({ node, distance: Math.abs(x - anchorX) });
            junctions.set(key, junction);
        }
    }

    return Array.from(junctions, ([key, { row, anchorX, side, members }]) => {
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
                    const x1 = anchorX + side * start;
                    const x2 = anchorX + side * end;
                    const dash = 6;
                    return (
                        <g key={end} className={participants.every(({ node }) => isDimmed(node.edit.edit_id)) ? "forge-history-dimmed" : undefined} opacity={focused ? 1 : 0.85}>
                            {colors.map((color, colorIndex) => (
                                <line key={color} x1={x1} y1={y} x2={x2} y2={y}
                                    stroke={color} strokeWidth={focused ? 3.5 : 2.5}
                                    strokeDasharray={colors.length > 1 ? `${dash} ${dash * (colors.length - 1)}` : undefined}
                                    strokeDashoffset={colors.length > 1 ? -colorIndex * dash : undefined} />
                            ))}
                            <line className="forge-history-edge-hit" x1={x1} y1={y} x2={x2} y2={y}
                                stroke="transparent" strokeWidth={12}
                                onClick={(event) => onSelect(participants.map(({ node }) => node), event)} />
                        </g>
                    );
                })}
            </g>
        );
    });
};

const MAX_ZOOM = 1.2;

const EditGraphView: React.FC<{
    graph: EditGraph;
    target: EditGraphTarget;
    visible: boolean;
    selectedId: number | null;
    onSelect: (id: number | null) => void;
}> = ({ graph, target, visible, selectedId, onSelect }) => {
    const { nodes, edges, leftLane, rightLane, baseRow, rowColors } = graph;
    const viewport = useRef<HTMLDivElement>(null);
    const [previewId, setPreviewId] = useState<number | null>(null);
    const [focusedId, setFocusedId] = useState<number | null>(null);
    const [groupFilter, setGroupFilter] = useState<FieldGroup[]>([]);
    const [statusFilter, setStatusFilter] = useState<EditStatus[]>([]);
    const [query, setQuery] = useState('');
    const [searchOpen, setSearchOpen] = useState(false);
    const [viewportWidth, setViewportWidth] = useState(0);
    const canvas = useRef<HTMLDivElement>(null);
    const detailCard = useRef<HTMLDivElement>(null);
    const [clickAnchor, setClickAnchor] = useState<{ id: number; x: number; y: number } | null>(null);
    const searchOverlay = useRef<HTMLDivElement>(null);
    const legendOverlay = useRef<HTMLDivElement>(null);
    const revealedOnOpen = useRef(false);
    const [overlayInsets, setOverlayInsets] = useState({ top: 0, bottom: 0 });
    const width = graphWidth(leftLane, rightLane);
    const zoom = viewportWidth > 0 ? Math.min(MAX_ZOOM, viewportWidth / width) : 1;
    const mainX = nodeX(0, leftLane);
    const mainTop = nodeY(0) - GEO.rowHeight / 2 - 6;
    // Leave equal space beyond the upper and lower state markers.
    const height = nodeY(baseRow) + mainTop;
    const nodeById = new Map(nodes.map((node) => [node.edit.edit_id, node]));
    const matchingNodes = nodes.filter((node) =>
        (!groupFilter.length || node.groups.some((group) => groupFilter.includes(group))) && (!statusFilter.length || statusFilter.includes(node.edit.status)),
    );
    const matchingIds = new Set(matchingNodes.map((node) => node.edit.edit_id));
    const candidateId = selectedId ?? previewId ?? focusedId;
    const activeId = candidateId;
    const selected = selectedId === null ? undefined : nodeById.get(selectedId);
    const filtering = groupFilter.length > 0 || statusFilter.length > 0;
    const isDimmed = (id: number) => activeId !== null ? id !== activeId : filtering && !matchingIds.has(id);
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
        setClickAnchor(null);
        onSelect(node.edit.edit_id);
        setSearchOpen(false);
        const element = viewport.current;
        const avatar = element?.querySelector<HTMLElement>(`[data-edit-graph-node="${node.edit.edit_id}"]`);
        if (!element || !avatar) return;
        const frame = element.getBoundingClientRect();
        const bounds = avatar.getBoundingClientRect();
        element.scrollTo({
            top: element.scrollTop + bounds.top - frame.top + (bounds.height - element.clientHeight - overlayInsets.top + overlayInsets.bottom) / 2,
            left: element.scrollLeft + bounds.left - frame.left - element.clientLeft + (bounds.width - element.clientWidth) / 2,
        });
        avatar.focus({ preventScroll: true });
    };

    useLayoutEffect(() => {
        const element = viewport.current;
        const search = searchOverlay.current;
        const legend = legendOverlay.current;
        if (!visible || !element || !search || !legend) return;

        const updateBounds = () => {
            if (element.clientWidth === 0) return;
            setViewportWidth(element.clientWidth);
            const top = search.offsetTop + search.offsetHeight;
            const bottom = element.offsetHeight - legend.offsetTop;
            setOverlayInsets((previous) =>
                previous.top === top && previous.bottom === bottom ? previous : { top, bottom },
            );
        };
        updateBounds();
        const observer = new ResizeObserver(updateBounds);
        observer.observe(element);
        observer.observe(search);
        observer.observe(legend);
        return () => observer.disconnect();
    }, [visible]);

    useLayoutEffect(() => {
        if (!visible) {
            revealedOnOpen.current = false;
            return;
        }
        const element = viewport.current;
        if (!element || overlayInsets.top === 0 || revealedOnOpen.current) return;
        revealedOnOpen.current = true;

        // Reveal a selection remembered from the list when opening the graph.
        const node = element.querySelector<HTMLElement>(`[data-edit-graph-node="${selectedId}"]`);
        if (!node) return;
        const bounds = node.getBoundingClientRect();
        const frame = element.getBoundingClientRect();
        if (bounds.top < frame.top + overlayInsets.top || bounds.bottom > frame.bottom - overlayInsets.bottom) {
            element.scrollTo({
                top: element.scrollTop + bounds.top - frame.top + (bounds.height - element.clientHeight - overlayInsets.top + overlayInsets.bottom) / 2,
            });
        }
    }, [visible, selectedId, overlayInsets]);

    useLayoutEffect(() => {
        const element = viewport.current;
        const drawing = canvas.current;
        const card = detailCard.current;
        if (!visible || !element || !drawing || !card || selectedId === null) return;

        const avatar = drawing.querySelector<HTMLElement>(`[data-edit-graph-node="${selectedId}"]`);
        const pointer = clickAnchor?.id === selectedId ? clickAnchor : null;
        const updatePosition = () => {
            const frame = element.getBoundingClientRect();
            const drawingBounds = drawing.getBoundingClientRect();
            const nodeBounds = avatar?.getBoundingClientRect();
            const anchor = pointer ? {
                x: drawingBounds.left + pointer.x * zoom - frame.left,
                y: drawingBounds.top + pointer.y * zoom - frame.top,
            } : {
                x: nodeBounds ? nodeBounds.left + nodeBounds.width / 2 - frame.left : frame.width / 2,
                y: nodeBounds ? nodeBounds.top + nodeBounds.height / 2 - frame.top : frame.height / 2,
            };
            const bounds = {
                left: element.clientLeft + 8,
                right: element.clientLeft + element.clientWidth - 8,
                top: overlayInsets.top + 6,
                bottom: frame.height - overlayInsets.bottom - 6,
            };
            const maxHeight = Math.max(0, bounds.bottom - bounds.top);
            card.style.maxWidth = `${Math.max(0, bounds.right - bounds.left)}px`;
            card.style.maxHeight = `${maxHeight}px`;
            const gap = pointer ? 12 : (nodeBounds?.width ?? 0) / 2 + 8;
            const { left, top } = positionEditCard(anchor, card.getBoundingClientRect(), bounds, gap);
            card.style.left = `${left}px`;
            card.style.top = `${top}px`;
            card.style.visibility = maxHeight > 0 ? 'visible' : 'hidden';
        };
        updatePosition();
        const observer = new ResizeObserver(updatePosition);
        observer.observe(card);
        observer.observe(element);
        element.addEventListener('scroll', updatePosition, { passive: true });
        return () => {
            observer.disconnect();
            element.removeEventListener('scroll', updatePosition);
        };
    }, [visible, selectedId, clickAnchor, zoom, overlayInsets]);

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
            setPreviewId(null);
            setFocusedId(null);
            onSelect(null);
        };
        window.addEventListener('keydown', escape, true);
        return () => window.removeEventListener('keydown', escape, true);
    }, [visible, searchOpen, searchTerm, selectedId, previewId, focusedId, onSelect]);

    const clearSelection = () => {
        setPreviewId(null);
        setFocusedId(null);
        onSelect(null);
    };

    const toggleSelection = (id: number, event?: React.MouseEvent) => {
        if (selectedId === id) {
            clearSelection();
            return;
        }

        const bounds = canvas.current?.getBoundingClientRect();
        setClickAnchor(event?.detail && bounds ? {
            id,
            x: (event.clientX - bounds.left) / zoom,
            y: (event.clientY - bounds.top) / zoom,
        } : null);
        onSelect(id);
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

    const orderedEdges = [
        ...edges.filter((edge) => edge.fromId !== activeId),
        ...edges.filter((edge) => edge.fromId === activeId),
    ];

    return (
        <div className="forge-history-stage">
            <div ref={searchOverlay} className="forge-history-search" onBlur={(event) => {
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
            <div ref={viewport} className="forge-history-viewport" style={{
                    backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
                    paddingBlock: `${overlayInsets.top}px ${overlayInsets.bottom}px`,
                    scrollPaddingBlock: `${overlayInsets.top}px ${overlayInsets.bottom}px`,
                }}
                tabIndex={0} role="region" aria-label="Граф правок" onPointerLeave={() => setPreviewId(null)}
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
                <div ref={canvas} className="forge-history-canvas" style={{ width, height, zoom }}>
                    <svg className="forge-history-lines" width={width} height={height} aria-label="Зв’язки між правками">
                        <line x1={mainX} y1={nodeY(baseRow)} x2={mainX} y2={mainTop}
                            stroke="var(--muted-foreground)" strokeOpacity={0.45} strokeWidth={3} />
                        <SharedJunctions graph={graph} activeId={activeId} isDimmed={isDimmed} onSelect={(participants, event) => {
                            const index = participants.findIndex((node) => node.edit.edit_id === selectedId);
                            if (index >= 0) clearSelection();
                            else toggleSelection(participants[0].edit.edit_id, event);
                        }} />
                        {orderedEdges.map((edge) => {
                            const child = nodeById.get(edge.fromId);
                            if (!child) return null;
                            const active = edge.fromId === activeId;
                            const endX = child.isTrunk ? mainX : nodeX(edge.fromLane, leftLane);
                            return (
                                <g key={edge.fromId} className={isDimmed(edge.fromId) ? "forge-history-dimmed" : undefined} opacity={active ? 1 : 0.85}>
                                    {child.groups.map((group, index) => {
                                        const offset = (index - (child.groups.length - 1) / 2) * 2.8;
                                        const path = branchPathsD(edge, leftLane, child.isTrunk, offset);
                                        return <path key={group} d={path} fill="none" stroke={getBranchColor(group, child.edit.status)}
                                            strokeWidth={child.groups.length === 1 ? (active ? 3.5 : 2.5) : 2} strokeLinecap="round" strokeLinejoin="round" />;
                                    })}
                                    <path className="forge-history-edge-hit" d={branchPathsD(edge, leftLane, child.isTrunk)}
                                        fill="none" stroke="transparent" strokeWidth={14} role="button" tabIndex={0}
                                        aria-pressed={edge.fromId === selectedId}
                                        aria-label={`Гілка правки #${edge.fromId} · ${child.edit.author?.username ?? ''}`}
                                        onClick={(event) => toggleSelection(edge.fromId, event)}
                                        onKeyDown={(event) => {
                                            if (event.key === 'Enter' || event.key === ' ') {
                                                event.preventDefault();
                                                toggleSelection(edge.fromId);
                                            }
                                        }} />
                                    {active && (
                                        <g pointerEvents="none">
                                            <circle cx={nodeX(edge.toLane, leftLane)} cy={nodeY(edge.toRow)} r={edge.parent === 'base' ? GEO.nodeRadius + 2 : 7} fill="none" stroke="var(--foreground)" />
                                            <circle cx={endX} cy={nodeY(edge.fromRow)} r={8} fill="none" stroke="var(--foreground)" />
                                        </g>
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
                            className={cn('forge-history-stop', isDimmed(node.edit.edit_id) && 'forge-history-dimmed',
                                STATUS_TEXT_CLASSES[node.edit.status] ?? 'forge-history-closed')}
                            style={{ left: nodeX(node.lane, leftLane), top: nodeY(node.row),
                                borderColor: STATUS_BADGE_COLORS[node.edit.status] }}>
                            <StatusIcon status={node.edit.status} className="forge-history-stop-icon" />
                        </span>
                    ))}
                    <StateNodeView x={mainX} y={nodeY(baseRow)} href={contentHref} />
                    <StateNodeView x={mainX} y={mainTop} href={contentHref} current />
                    {nodes.map((node) => (
                        <EditNodeView key={node.edit.edit_id} node={node} leftLane={leftLane}
                            dimmed={isDimmed(node.edit.edit_id)} selected={node.edit.edit_id === selectedId} onSelect={() => toggleSelection(node.edit.edit_id)}
                            onPreview={setPreviewId} onFocusNode={setFocusedId} />
                    ))}
                </div>
            </div>
            {selected && (
                <EditDetails key={selected.edit.edit_id} cardRef={detailCard} node={selected} onClose={() => {
                    viewport.current?.querySelector<HTMLElement>(`[data-edit-graph-node="${selected.edit.edit_id}"]`)?.focus({ preventScroll: true });
                    clearSelection();
                }} />
            )}
            <div ref={legendOverlay} className="forge-history-legend-overlay">
                {filtering && matchingNodes.length === 0 && <p className="forge-history-filter-empty forge-history-hint" role="status">За цими фільтрами правок немає</p>}
                <div className="forge-history-legend-bar" role="group" aria-label="Фільтри правок">
                    {graph.presentGroups.map((group) => (
                        <Button key={`group:${group}`} type="button" variant="ghost" size="sm" className="forge-history-legend-item" aria-pressed={groupFilter.includes(group)}
                            onClick={() => { setGroupFilter((current) => current.includes(group) ? current.filter((value) => value !== group) : [...current, group]); setPreviewId(null); setFocusedId(null); }}>
                            <span className="forge-history-swatch" style={{ background: getGroupColor(group) }} />
                            <span className="forge-history-legend-label">{getGroupLabel(group)}</span>
                        </Button>
                    ))}
                    {statuses.map((status) => (
                        <Button key={`status:${status}`} type="button" variant="ghost" size="sm" className="forge-history-legend-item" aria-pressed={statusFilter.includes(status)}
                            onClick={() => { setStatusFilter((current) => current.includes(status) ? current.filter((value) => value !== status) : [...current, status]); setPreviewId(null); setFocusedId(null); }}>
                            <StatusIcon status={status} className={cn('forge-history-legend-icon', STATUS_TEXT_CLASSES[status])} />
                            <span className="forge-history-legend-label">{getStatusLabel(status)}</span>
                        </Button>
                    ))}
                </div>
            </div>
        </div>
    );
};

const EditDetails: React.FC<{
    node: EditGraphNode;
    cardRef: React.Ref<HTMLDivElement>;
    onClose: () => void;
}> = ({ node, cardRef, onClose }) => {
    const { edit, fields, fieldParents } = node;
    const parents = new Set(Object.values(fieldParents));
    const authorName = edit.author?.username ?? 'Невідомий автор';
    const avatar = edit.author?.avatar
        ? <Image className="forge-history-details-avatar" src={edit.author.avatar} alt="" />
        : <span className="forge-history-details-avatar" aria-hidden="true">{authorName.slice(0, 1)}</span>;
    const date = new Date(edit.created * 1000);

    return (
        <Card ref={cardRef} role="region" aria-label={`Правка #${edit.edit_id}`} className="forge-history-details">
            <CardHeader className="forge-history-details-heading">
                <h3>Правка #{edit.edit_id}</h3>
                <Badge variant="outline" className={cn('forge-history-details-status', STATUS_TEXT_CLASSES[edit.status])}>
                    <StatusIcon status={edit.status} /> {getStatusLabel(edit.status)}
                </Badge>
                <Button type="button" variant="ghost" size="icon-sm" className="forge-history-details-close" aria-label="Закрити деталі правки" onClick={onClose}>
                    <X className="forge-history-icon" aria-hidden="true" />
                </Button>
            </CardHeader>
            <div className="forge-history-details-row">
                {edit.author?.username ? (
                    <a className="forge-history-details-profile" href={`/u/${encodeURIComponent(edit.author.username)}`} aria-label={authorName}>
                        {avatar}
                    </a>
                ) : avatar}
                <div className="forge-history-details-byline">
                    <p className="forge-history-author" title={authorName}>{authorName}</p>
                    <time className="forge-history-hint" dateTime={date.toISOString()}>
                        {date.toLocaleDateString('uk-UA', { day: 'numeric', month: 'short', year: 'numeric' }).replace(/ р\.$/, '')}
                        {' '}{date.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}
                    </time>
                </div>
            </div>
            {fields.length > 0 && (
                <div className="forge-history-fields">
                    {fields.map((field) => (
                        <Badge key={field} variant="outline" className="forge-history-field">
                            <span className="forge-history-swatch" style={{ background: getGroupColor(getFieldGroup(field)) }} />
                            {getFieldLabel(field)}
                        </Badge>
                    ))}
                </div>
            )}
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
            <CardFooter className="forge-history-details-footer">
                <Button asChild size="sm" variant="secondary" className="forge-history-details-link">
                    <a href={`/edit/${edit.edit_id}`}>
                        Відкрити правку <ArrowUpRight className="forge-history-icon" aria-hidden="true" />
                    </a>
                </Button>
            </CardFooter>
        </Card>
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
