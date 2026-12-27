import type { EditListItem } from "@/services/editService";

type BaseFieldGroup = "title" | "synopsis" | "synonyms" | "other";
type LocalizedField = "title" | "synopsis";
type LocalizedGroup = `${LocalizedField}:${string}`;
export type FieldGroup = BaseFieldGroup | LocalizedGroup;

/** Virtual root of the main line: the initial content state (user 0). */
export const BASE_ID = -1;

const GROUP_ORDER: BaseFieldGroup[] = ["title", "synopsis", "synonyms", "other"];

const GROUP_LABELS: Record<BaseFieldGroup, string> = {
	title: "Назва",
	synopsis: "Опис",
	synonyms: "Синоніми",
	other: "Інше",
};

const GROUP_COLORS: Record<BaseFieldGroup, string> = {
	title: "#60a5fa",
	synopsis: "#4ade80",
	synonyms: "#c084fc",
	other: "#f472b6",
};

const LOCALIZED_COLORS: Record<LocalizedField, ReadonlyMap<string, string>> = {
	title: new Map([
		["ua", "#60a5fa"],
		["en", "#fb923c"],
		["ja", "#a78bfa"],
		["original", "#2dd4bf"],
	]),
	synopsis: new Map([
		["ua", "#4ade80"],
		["en", "#fbbf24"],
		["ja", "#22d3ee"],
	]),
};

const languageNames = new Intl.DisplayNames(["uk"], { type: "language", fallback: "none" });

const isLocalizedGroup = (group: FieldGroup): group is LocalizedGroup =>
	group.startsWith("title:") || group.startsWith("synopsis:");

const localizedField = (group: LocalizedGroup): LocalizedField =>
	group.startsWith("title:") ? "title" : "synopsis";

export const getGroupLabel = (group: FieldGroup): string => {
	if (!isLocalizedGroup(group)) return GROUP_LABELS[group];
	const field = localizedField(group);
	const language = group.slice(field.length + 1);
	if (language === "original") return "Оригінальна назва";

	let name: string | undefined;
	try {
		const tag = language.replace(/^ua(?=-|$)/, "uk");
		name = languageNames.of(tag);
	} catch {
		// Unknown or malformed tags can still be displayed by their code.
	}
	return `${GROUP_LABELS[field]} · ${name ?? language.toUpperCase()}`;
};

export const getGroupColor = (group: FieldGroup): string => {
	if (!isLocalizedGroup(group)) return GROUP_COLORS[group];
	const field = localizedField(group);
	const language = group.slice(field.length + 1);
	const color = LOCALIZED_COLORS[field].get(language);
	if (color) return color;

	// Keep the color stable when the same language appears in other graphs.
	let hash = field === "title" ? 137 : 0;
	for (const character of language) {
		hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
	}
	return `hsl(${hash % 360} 75% 65%)`;
};

const groupOrder = (group: FieldGroup): number =>
	GROUP_ORDER.indexOf(isLocalizedGroup(group) ? localizedField(group) : group);

const sortGroups = (groups: Iterable<FieldGroup>): FieldGroup[] =>
	[...new Set(groups)].sort((a, b) => groupOrder(a) - groupOrder(b) || a.localeCompare(b));

const FIELD_GROUP_BY_FIELD = new Map<string, FieldGroup>([
	["title", "title"],
	["name", "title"],
	["title_original", "title:original"],
	["name_native", "title:original"],
	["synopsis", "synopsis"],
	["description", "synopsis"],
	["synonyms", "synonyms"],
]);

export const getFieldGroup = (field: string): FieldGroup => {
	const knownGroup = FIELD_GROUP_BY_FIELD.get(field);
	if (knownGroup) return knownGroup;

	const match = /^(title|name|synopsis|description)_([a-z]{2,3}(?:[-_][a-z0-9]{2,8})*)$/i.exec(field);
	if (!match) return "other";

	const [, prefix, language] = match;
	const kind = /^(title|name)$/i.test(prefix) ? "title" : "synopsis";
	const tag = language.toLowerCase().replace(/_/g, "-").replace(/^uk(?=-|$)/, "ua");
	return `${kind}:${tag}`;
};

export interface EditGraphNode {
	edit: EditListItem;
	/** Fields whose value this edit changes (diff of before/after). */
	fields: string[];
	/** Field groups this edit touches, in canonical order. */
	groups: FieldGroup[];
	/**
	 * Inferred ancestors, newest first; BASE_ID means the initial state.
	 */
	parentIds: number[];
	fieldParents: Record<string, number>;
	/** Accepted edits merge back into the main line. */
	isTrunk: boolean;
	lane: number;
	/** Row index, 0 is the newest edit (row dots and horizontals live here). */
	row: number;
	/** Avatar Y — vertical middle of this edit's branch (nudged off row centers). */
	avatarY: number;
}

export interface EditGraphEdge {
	/** Child (newer) node. */
	fromId: number;
	/** Parent (older) node or BASE_ID. */
	toId: number;
	fromLane: number;
	toLane: number;
	fromRow: number;
	toRow: number;
	/** Whether the branch starts at a previous edit or the initial state. */
	parent: "node" | "base";
}

export interface EditGraph {
	/** Newest first, matching row order. */
	nodes: EditGraphNode[];
	edges: EditGraphEdge[];
	leftLane: number;
	rightLane: number;
	/** Row index of the virtual base node (below the oldest edit). */
	baseRow: number;
	/** Branch colors through each row's dot on main (merged own end + children starts); empty rows get no dot. */
	rowColors: FieldGroup[][];
	/** Groups present anywhere in the graph (for the legend). */
	presentGroups: FieldGroup[];
}

/** Shared geometry so layout and rendering always agree. */
export const GEO = {
	nodeSize: 34,
	nodeRadius: 17,
	laneWidth: 56,
	rowHeight: 64,
	padX: 28,
	padY: 32,
	cornerRadius: 12,
	dotRadius: 4,
} as const;

/** Side lanes alternate around main. */
const sideLane = (index: number): number =>
	index % 2 === 0 ? index / 2 + 1 : -(index + 1) / 2;

const sidePadding = GEO.padX + GEO.nodeRadius;

export const graphWidth = (leftLane: number, rightLane: number): number =>
	2 * sidePadding + (rightLane - leftLane) * GEO.laneWidth;

/** A lane is a signed distance from main, measured in lane widths. */
export const nodeX = (lane: number, leftLane: number): number =>
	sidePadding + (lane - leftLane) * GEO.laneWidth;

export const nodeY = (row: number): number =>
	GEO.padY + row * GEO.rowHeight + GEO.rowHeight / 2;

export const positionEditCard = (
	anchor: { x: number; y: number },
	card: { width: number; height: number },
	bounds: { left: number; top: number; right: number; bottom: number },
	gap: number,
): { left: number; top: number } => {
	const rightSpace = bounds.right - anchor.x;
	const leftSpace = anchor.x - bounds.left;
	const bottomSpace = bounds.bottom - anchor.y;
	const topSpace = anchor.y - bounds.top;
	const right = rightSpace >= leftSpace;
	const below = bottomSpace >= topSpace;
	const beside = Math.max(leftSpace, rightSpace) >= card.width + gap ||
		Math.max(topSpace, bottomSpace) < card.height + gap;

	const x = beside ? (right ? anchor.x + gap : anchor.x - gap - card.width) : anchor.x - card.width / 2;
	const y = beside ? anchor.y - card.height / 2 : (below ? anchor.y + gap : anchor.y - gap - card.height);
	return {
		left: Math.max(bounds.left, Math.min(x, bounds.right - card.width)),
		top: Math.max(bounds.top, Math.min(y, bounds.bottom - card.height)),
	};
};

const valueEquals = (a: unknown, b: unknown): boolean => {
	if (a === b) return true;
	if (typeof a !== typeof b) return false;
	if (a === null || b === null) return false;
	if (Array.isArray(a) || Array.isArray(b)) {
		if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
		return a.every((item, index) => valueEquals(item, b[index]));
	}
	if (typeof a === "object") {
		const aRecord = a as Record<string, unknown>;
		const bRecord = b as Record<string, unknown>;
		const aKeys = Object.keys(aRecord);
		const bKeys = Object.keys(bRecord);
		if (aKeys.length !== bKeys.length) return false;
		return aKeys.every(
			(key) => key in bRecord && valueEquals(aRecord[key], bRecord[key]),
		);
	}
	return false;
};

/** Fields an edit actually changes; falls back to the touched keys. */
export const getChangedFields = (edit: EditListItem): string[] => {
	const before = edit.before ?? {};
	const after = edit.after ?? {};
	const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
	const changed = [...keys].filter((key) => !valueEquals(before[key], after[key]));
	return changed.length > 0 ? changed : [...keys];
};

interface PreparedEdit {
	edit: EditListItem;
	fields: string[];
}

/**
 * Infers line ancestry from before/after snapshots. For every field an edit
 * touches, use the newest earlier edit that produced its before value.
 * Edits with the same before value inherit a shared source. If neither
 * snapshot supports a dependency, the branch starts at the initial state.
 *
 * The newest inferred parent drives the branch. The panel retains the
 * sources of individual fields for edits that span multiple versions. The
 * inference is a heuristic — the API does not store explicit dependencies
 * between edits.
 */
const inferParents = (
	prepared: PreparedEdit[],
	targets: PreparedEdit[],
): Map<number, { parentIds: number[]; fieldParents: Record<string, number> }> => {
	// Oldest first so every candidate parent precedes its children.
	const ordered = [...prepared].sort(
		(a, b) => a.edit.created - b.edit.created || a.edit.edit_id - b.edit.edit_id,
	);
	const indexById = new Map(ordered.map((item, index) => [item.edit.edit_id, index]));

	// Every edit touching a field, newest first.
	const fieldCandidates = new Map<string, PreparedEdit[]>();
	for (const item of ordered) {
		for (const field of item.fields) {
			const list = fieldCandidates.get(field) ?? [];
			list.push(item);
			fieldCandidates.set(field, list);
		}
	}
	for (const list of fieldCandidates.values()) list.reverse();

	const memo = new Map<string, number | null>();

	const resolveFieldParent = (item: PreparedEdit, field: string): number | null => {
		const key = `${item.edit.edit_id}:${field}`;
		const cached = memo.get(key);
		if (cached !== undefined) return cached;

		const before = item.edit.before ?? {};
		let result: number | null = null;

		if (field in before) {
			const itemIndex = indexById.get(item.edit.edit_id) ?? 0;
			const candidates = (fieldCandidates.get(field) ?? []).filter(
				(candidate) => (indexById.get(candidate.edit.edit_id) ?? 0) < itemIndex,
			);

			// 1. Value match, newest first.
			for (const candidate of candidates) {
				const after = candidate.edit.after ?? {};
				if (field in after && valueEquals(after[field], before[field]) &&
					!valueEquals(candidate.edit.before?.[field], after[field])) {
					result = candidate.edit.edit_id;
					break;
				}
			}

			// 2. Shared base value: parallel branch, inherit that line's parent.
			if (result === null) {
				for (const candidate of candidates) {
					const candidateBefore = candidate.edit.before ?? {};
					if (field in candidateBefore && valueEquals(candidateBefore[field], before[field])) {
						result = resolveFieldParent(candidate, field);
						break;
					}
				}
			}
		}

		memo.set(key, result);
		return result;
	};

	const parents = new Map<number, { parentIds: number[]; fieldParents: Record<string, number> }>();
	for (const item of targets) {
		const parentIds = new Set<number>();
		const fieldParents: Record<string, number> = Object.create(null);
		for (const field of item.fields) {
			const parentId = resolveFieldParent(item, field);
			fieldParents[field] = parentId ?? BASE_ID;
			if (parentId !== null) parentIds.add(parentId);
		}
		// Newest first: the first parent drives the primary fork.
		const sorted = [...parentIds].sort((a, b) => {
			const left = ordered[indexById.get(a) ?? -1];
			const right = ordered[indexById.get(b) ?? -1];
			if (!left || !right) return 0;
			return right.edit.created - left.edit.created || right.edit.edit_id - left.edit.edit_id;
		});
		parents.set(item.edit.edit_id, { parentIds: sorted, fieldParents });
	}

	return parents;
};

/** Point where a branch leaves the shared horizontal run. */
export const branchJunctionX = (edge: EditGraphEdge, leftLane: number, anchorLane: number): number => {
	const anchorX = nodeX(anchorLane, leftLane);
	const laneX = nodeX(edge.fromLane, leftLane);
	return laneX - Math.sign(laneX - anchorX) * GEO.cornerRadius;
};

export const branchPathsD = (
	edge: EditGraphEdge,
	leftLane: number,
	merged: boolean,
	offset = 0,
): string => {
	const laneX = nodeX(edge.fromLane, leftLane) + offset;
	const startX = branchJunctionX(edge, leftLane, edge.toLane);
	const endX = branchJunctionX(edge, leftLane, 0);
	const startY = nodeY(edge.toRow);
	const endY = nodeY(edge.fromRow);
	const start = edge.fromLane === edge.toLane
		? `M ${nodeX(edge.toLane, leftLane)} ${startY}`
		: `M ${startX} ${startY} Q ${laneX} ${startY} ${laneX} ${startY - GEO.cornerRadius}`;
	const end = merged
		? `L ${laneX} ${endY + GEO.cornerRadius} Q ${laneX} ${endY} ${endX} ${endY}`
		: `L ${laneX} ${endY}`;
	return `${start} ${end}`;
};

export const buildEditGraph = (edits: EditListItem[]): EditGraph => {
	const prepared: PreparedEdit[] = edits.map((edit) => ({
		edit,
		fields: getChangedFields(edit),
	}));

	// Newest first: row 0 is the most recent edit.
	prepared.sort(
		(a, b) => b.edit.created - a.edit.created || b.edit.edit_id - a.edit.edit_id,
	);

	const isTrunk = (edit: EditListItem): boolean => edit.status === "accepted";
	// Accepted edits end on main. Other edits end on their own lanes.
	const parents = inferParents(prepared, prepared);

	const baseRow = prepared.length;
	const nodes: EditGraphNode[] = prepared.map((item, row) => {
		const groups = sortGroups(item.fields.map(getFieldGroup));
		const effectiveGroups = groups.length > 0 ? groups : (["other"] as FieldGroup[]);
		return {
			edit: item.edit,
			fields: item.fields,
			groups: effectiveGroups,
			parentIds: parents.get(item.edit.edit_id)?.parentIds ?? [],
			fieldParents: parents.get(item.edit.edit_id)?.fieldParents ?? {},
			isTrunk: isTrunk(item.edit),
			lane: 0,
			row,
			avatarY: 0,
		};
	});

	// Nodes without any inferred parent fork from the initial state.
	for (const node of nodes) {
		if (node.parentIds.length === 0) {
			node.parentIds = [BASE_ID];
		}
	}

	// One parent link per edit. Multi-field edits used to keep one link per
	// inferred parent, and every extra parent on the main line drew its own
	// line from it — reading as several branch starts for a single edit.
	for (const node of nodes) {
		node.parentIds = node.parentIds.slice(0, 1);
	}

	const rowById = new Map(nodes.map((node) => [node.edit.edit_id, node.row]));
	const nodeById = new Map(nodes.map((node) => [node.edit.edit_id, node]));

	const presentGroups = sortGroups(nodes.flatMap((node) => node.groups));
	const lanes: { position: number; endRow: number; groups: FieldGroup[]; type: string }[] = [];
	const preferredLanes = new Map<string, number>();
	for (const node of nodes) {
		const type = node.groups.join("|");
		const preferred = preferredLanes.get(type);
		// Rows are processed newest first. An expired span leaves its lane
		// free, so a new lane is needed only when every existing one is busy.
		const free = lanes.filter(({ endRow }) => endRow <= node.row);
		let lane = free.find(({ position }) => position === preferred) ??
			free.find((candidate) => candidate.type === type) ??
			free.find((candidate) => candidate.groups.some((group) => node.groups.includes(group))) ??
			free[0];

		const endRow = rowById.get(node.parentIds[0]) ?? baseRow;
		if (lane) {
			lane.endRow = endRow;
			lane.groups = node.groups;
			lane.type = type;
		} else {
			lane = { position: sideLane(lanes.length), endRow, groups: node.groups, type };
			lanes.push(lane);
		}
		node.lane = lane.position;
		if (preferred === undefined) preferredLanes.set(type, lane.position);
	}

	const occupiedLanes = [0, ...lanes.map(({ position }) => position)];
	const leftLane = Math.min(...occupiedLanes);
	const rightLane = Math.max(...occupiedLanes);

	const edges: EditGraphEdge[] = [];
	for (const node of nodes) {
		// Exactly one branch per edit (parentIds was truncated to the primary
		// parent above). Start at the parent's endpoint.
		const parentId = node.parentIds[0];
		if (parentId === undefined) continue;
		const parentNode = parentId === BASE_ID ? undefined : nodeById.get(parentId);
		const parentKind: EditGraphEdge["parent"] = parentId === BASE_ID ? "base" : "node";
		const toRow = parentId === BASE_ID ? baseRow : (parentNode?.row ?? baseRow);
		edges.push({
			fromId: node.edit.edit_id,
			toId: parentId,
			fromLane: node.lane,
			toLane: parentNode && !parentNode.isTrunk ? parentNode.lane : 0,
			fromRow: node.row,
			toRow,
			parent: parentKind,
		});
	}

	// Avatar Y: the exact vertical middle of the branch (between the edit's
	// own row and its parent's row).
	for (const node of nodes) {
		const parentId = node.parentIds[0];
		const parentRow =
			parentId === undefined || parentId === BASE_ID
				? baseRow
				: (rowById.get(parentId) ?? baseRow);
		node.avatarY = (nodeY(node.row) + nodeY(parentRow)) / 2;
	}

	// Keep avatars clear of neighboring shared runs and their elbows.
	const mainX = nodeX(0, leftLane);
	const connectors: { id: number; laneX: number; anchorX: number; rowY: number }[] = [];
	for (const edge of edges) {
		const laneX = nodeX(edge.fromLane, leftLane);
		if (edge.fromLane !== edge.toLane) {
			connectors.push({ id: edge.fromId, laneX, anchorX: nodeX(edge.toLane, leftLane), rowY: nodeY(edge.toRow) });
		}
		if (nodeById.get(edge.fromId)?.isTrunk) {
			connectors.push({ id: edge.fromId, laneX, anchorX: mainX, rowY: nodeY(edge.fromRow) });
		}
	}
	const crossesConnector = (id: number, x: number, y: number): boolean =>
		connectors.some(({ id: edgeId, laneX, anchorX, rowY }) =>
			edgeId !== id &&
			Math.abs(y - rowY) < GEO.nodeRadius + 3 &&
			x >= Math.min(anchorX, laneX) && x <= Math.max(anchorX, laneX),
		);
	for (const node of nodes) {
		const laneX = nodeX(node.lane, leftLane);
		const collidesWithAvatar = (y: number): boolean =>
			nodes.some((other) =>
				other !== node &&
				Math.hypot(nodeX(other.lane, leftLane) - laneX, other.avatarY - y) <
					2 * GEO.nodeRadius + 2,
			);
		if (!crossesConnector(node.edit.edit_id, laneX, node.avatarY) && !collidesWithAvatar(node.avatarY)) continue;
		const parentId = node.parentIds[0];
		const parentRow =
			parentId === undefined || parentId === BASE_ID
				? baseRow
				: (rowById.get(parentId) ?? baseRow);
		const endY = nodeY(node.row);
		const startY = nodeY(parentRow);
		const mid = node.avatarY;
		// Bounds also clear stop dots: a stopped branch ends with a dot at its
		// row center, and a foreign stop dot can sit at this branch's start row
		// on the same lane (child of a not-merged parent packed onto it).
		const minY = endY + GEO.nodeRadius + GEO.dotRadius + 4;
		const maxY = startY - GEO.nodeRadius - GEO.dotRadius - 2;
		for (let step = 1; step <= 48; step += 1) {
			const offset = 8 * Math.ceil(step / 2) * (step % 2 === 1 ? 1 : -1);
			const candidate = mid + offset;
			if (candidate < minY || candidate > maxY) {
				continue;
			}
			if (crossesConnector(node.edit.edit_id, laneX, candidate)) continue;
			if (collidesWithAvatar(candidate)) continue;
			node.avatarY = candidate;
			break;
		}
	}

	// Dot colors per row on main: the starts of the row edit's children plus
	// the row edit's own end — but only when that end actually reaches main
	// (merged edits). A stopped branch ends on its own lane, so its row gets
	// no main dot. Shared points get a
	// multicolor conic dot; rows with no colors get no dot at all.
	const rowColors: FieldGroup[][] = Array.from({ length: baseRow }, () => []);
	for (const node of nodes) {
		if (node.isTrunk) rowColors[node.row].push(...node.groups);
	}
	for (const edge of edges) {
		const child = nodeById.get(edge.fromId);
		if (edge.parent === "node" && edge.toLane === 0 && child) rowColors[edge.toRow].push(...child.groups);
	}

	return {
		nodes,
		edges,
		leftLane,
		rightLane,
		baseRow,
		rowColors,
		presentGroups,
	};
};
