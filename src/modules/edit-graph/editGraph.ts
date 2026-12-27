import type { EditListItem } from "@/services/editService";

export type FieldGroup = "title" | "synopsis" | "synonyms" | "other";

/** Virtual root of the main line: the initial content state (user 0). */
export const BASE_ID = -1;

export const GROUP_ORDER: FieldGroup[] = ["title", "synopsis", "synonyms", "other"];

export const GROUP_LABELS: Record<FieldGroup, string> = {
	title: "Назва",
	synopsis: "Опис",
	synonyms: "Синоніми",
	other: "Інше",
};

export const GROUP_COLORS: Record<FieldGroup, string> = {
	title: "#60a5fa",
	synopsis: "#4ade80",
	synonyms: "#c084fc",
	other: "#f472b6",
};

const FIELD_GROUP_BY_FIELD: Record<string, FieldGroup> = {
	title_ua: "title",
	title_en: "title",
	title_ja: "title",
	title_original: "title",
	name_ua: "title",
	name_en: "title",
	name_ja: "title",
	name_native: "title",
	synopsis_ua: "synopsis",
	synopsis_en: "synopsis",
	description_ua: "synopsis",
	description_en: "synopsis",
	synonyms: "synonyms",
};

export const getFieldGroup = (field: string): FieldGroup =>
	FIELD_GROUP_BY_FIELD[field] ?? "other";

export interface EditGraphNode {
	edit: EditListItem;
	/** Fields whose value this edit changes (diff of before/after). */
	fields: string[];
	/** Field groups this edit touches, in canonical order. */
	groups: FieldGroup[];
	primaryGroup: FieldGroup;
	/**
	 * Inferred ancestors, newest first; BASE_ID means the initial state.
	 * Trunk (accepted) nodes carry no parents — the main line is implicit.
	 */
	parentIds: number[];
	/** Accepted edits live on the main line (lane 0). */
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
	/** Group of the child node, used for the edge color. */
	group: FieldGroup;
	/** Where the branch starts: the parent's row on main, or the base node. */
	parent: "node" | "base";
}

export interface EditGraph {
	/** Newest first, matching row order. */
	nodes: EditGraphNode[];
	edges: EditGraphEdge[];
	laneCount: number;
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
	rowHeight: 56,
	padX: 28,
	padY: 32,
	cornerRadius: 14,
	dotRadius: 4,
} as const;

/**
 * Lanes alternate around the centered main line: lane 0 is Main itself,
 * odd lanes sit to its right, even lanes to its left, each further out.
 */
export const laneCell = (lane: number): number =>
	lane === 0 ? 0 : lane % 2 === 1 ? (lane + 1) / 2 : -(lane / 2);

export const maxCell = (laneCount: number): number => Math.ceil((laneCount - 1) / 2);

export const graphWidth = (laneCount: number): number =>
	GEO.padX * 2 + (2 * maxCell(laneCount) + 1) * GEO.laneWidth;

export const nodeX = (lane: number, laneCount: number): number =>
	GEO.padX + (laneCell(lane) + maxCell(laneCount)) * GEO.laneWidth + GEO.laneWidth / 2;

export const nodeY = (row: number): number =>
	GEO.padY + row * GEO.rowHeight + GEO.rowHeight / 2;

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
 * touches, the parent is resolved in three steps:
 *
 * 1. Value match — the newest earlier edit whose `after` equals this edit's
 *    `before` on that field. The author clearly based the edit on that result.
 * 2. Sibling inherit — an earlier edit shares the same `before` base value,
 *    so this edit is a parallel branch of it and inherits its parent.
 * 3. Temporal fallback — no listed edit produced or shared this base value
 *    (stale or drifted snapshots); approximate with the newest earlier edit
 *    touching the field.
 *
 * Every per-field parent is computed, but only the newest one is kept as the
 * edit's single parent link, so each edit has exactly one branch start. The
 * inference is a heuristic — the API does not store explicit dependencies
 * between edits.
 */
const inferParents = (
	prepared: PreparedEdit[],
	targets: PreparedEdit[],
): Map<number, number[]> => {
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
				if (field in after && valueEquals(after[field], before[field])) {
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

			// 3. Temporal approximation.
			if (result === null && candidates.length > 0) {
				result = candidates[0].edit.edit_id;
			}
		}

		memo.set(key, result);
		return result;
	};

	const parents = new Map<number, number[]>();
	for (const item of targets) {
		const parentIds = new Set<number>();
		for (const field of item.fields) {
			const parentId = resolveFieldParent(item, field);
			if (parentId !== null) parentIds.add(parentId);
		}
		// Newest first: the first parent drives the primary fork.
		const sorted = [...parentIds].sort((a, b) => {
			const left = ordered[indexById.get(a) ?? -1];
			const right = ordered[indexById.get(b) ?? -1];
			if (!left || !right) return 0;
			return right.edit.created - left.edit.created || right.edit.edit_id - left.edit.edit_id;
		});
		parents.set(item.edit.edit_id, sorted);
	}

	return parents;
};

/** Route from a parent (older, lower row) to a child (newer, upper row). */
/**
 * One edit = one branch that leaves the main line at its start point — the
 * parent's row center (or the base node's side edge for branches from
 * "стан 0") — runs horizontally to the edit's lane and climbs vertically.
 * The avatar sits at the vertical middle of the climb (avatarY), threaded on
 * the line — never at a corner or an end.
 *
 * The end half depends on whether the edit merged into the content:
 * - merged (accepted): rounded corner + horizontal back to the main line at
 *   the edit's own row center;
 * - not merged: the climb simply stops at the edit's own row center — the
 *   branch never rejoin main, and the renderer marks the stop with a dot.
 *
 * Returned as two paths split at the avatar center.
 */
export const branchPathsD = (
	edge: EditGraphEdge,
	laneCount: number,
	avatarY: number,
	merged: boolean,
): { startD: string; endD: string } => {
	const x0 = nodeX(0, laneCount);
	const laneX = nodeX(edge.fromLane, laneCount);
	const startY = nodeY(edge.toRow);
	const endY = nodeY(edge.fromRow);
	const sign = laneX > x0 ? 1 : -1;
	const corner = GEO.cornerRadius;
	const startX = edge.parent === "base" ? x0 + sign * GEO.nodeRadius : x0;
	const startD = [
		`M ${startX} ${startY}`,
		`L ${laneX - sign * corner} ${startY}`,
		`Q ${laneX} ${startY} ${laneX} ${startY - corner}`,
		`L ${laneX} ${avatarY}`,
	].join(" ");
	const endD = merged
		? [
			`M ${laneX} ${avatarY}`,
			`L ${laneX} ${endY + corner}`,
			`Q ${laneX} ${endY} ${laneX - sign * corner} ${endY}`,
			`L ${x0} ${endY}`,
		].join(" ")
		: [`M ${laneX} ${avatarY}`, `L ${laneX} ${endY}`].join(" ");
	return { startD, endD };
};

interface LaneInterval {
	start: number;
	end: number;
}

const overlaps = (a: LaneInterval, b: LaneInterval): boolean =>
	a.start < b.end && b.start < a.end;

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
	// Every edit forks from somewhere — accepted edits included: their fork
	// starts at the main line where the parent state was merged in.
	const parents = inferParents(prepared, prepared);

	const baseRow = prepared.length;
	const nodes: EditGraphNode[] = prepared.map((item, row) => {
		const groups = GROUP_ORDER.filter((group) =>
			item.fields.some((field) => getFieldGroup(field) === group),
		);
		const effectiveGroups = groups.length > 0 ? groups : (["other"] as FieldGroup[]);
		return {
			edit: item.edit,
			fields: item.fields,
			groups: effectiveGroups,
			primaryGroup: effectiveGroups[0],
			parentIds: parents.get(item.edit.edit_id) ?? [],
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

	/**
	 * Git-style lane packing. Every side branch exclusively owns its lane for
	 * the rows it spans (child row up to its oldest parent row), so branch
	 * lines never cross unrelated nodes. Same-group branches prefer the lane
	 * their group used last, keeping types visually clustered when space allows.
	 */
	const laneIntervals: LaneInterval[][] = [[]]; // lane 0 is the main line
	const groupLastLane = new Map<FieldGroup, number>();

	for (const node of nodes) {
		const parentRows = node.parentIds.map((id) =>
			id === BASE_ID ? baseRow : (rowById.get(id) ?? baseRow),
		);
		const interval: LaneInterval = {
			start: node.row,
			end: Math.max(...parentRows),
		};
		const isFree = (lane: number): boolean =>
			(laneIntervals[lane] ?? []).every((taken) => !overlaps(taken, interval));

		let chosen = -1;
		const preferred = groupLastLane.get(node.primaryGroup);
		if (preferred !== undefined && preferred >= 1 && isFree(preferred)) {
			chosen = preferred;
		}
		if (chosen === -1) {
			for (let lane = 1; lane < laneIntervals.length; lane += 1) {
				if (isFree(lane)) {
					chosen = lane;
					break;
				}
			}
		}
		if (chosen === -1) {
			chosen = laneIntervals.length;
			laneIntervals.push([]);
		}

		node.lane = chosen;
		laneIntervals[chosen].push(interval);
		groupLastLane.set(node.primaryGroup, chosen);
	}

	const laneCount = Math.max(1, laneIntervals.length);

	const edges: EditGraphEdge[] = [];
	for (const node of nodes) {
		// Exactly one branch per edit (parentIds was truncated to the primary
		// parent above). The branch starts on main at the parent's row center,
		// or at the base node for branches from the initial state.
		const parentId = node.parentIds[0];
		if (parentId === undefined) continue;
		const parentNode = parentId === BASE_ID ? undefined : nodeById.get(parentId);
		const parentKind: EditGraphEdge["parent"] = parentId === BASE_ID ? "base" : "node";
		const toLane = parentKind === "node" ? (parentNode?.lane ?? 0) : 0;
		const toRow = parentId === BASE_ID ? baseRow : (parentNode?.row ?? baseRow);
		edges.push({
			fromId: node.edit.edit_id,
			toId: parentId,
			fromLane: node.lane,
			toLane,
			fromRow: node.row,
			toRow,
			group: node.primaryGroup,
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

	// Horizontals only ever run at row centers. An avatar sitting exactly on a
	// row center can be crossed by a foreign horizontal spanning its lane, so
	// nudge only those avatars by the minimum clearance to the nearest safe Y
	// inside their own branch span (any off-row-center Y is safe, because
	// horizontals exist only at row centers). Only merged branches run an end
	// horizontal back to main — stopped branches just end on their lane.
	const x0 = nodeX(0, laneCount);
	const horizontals: { y: number; x1: number; x2: number }[] = [];
	for (const edge of edges) {
		const laneX = nodeX(edge.fromLane, laneCount);
		const sign = laneX > x0 ? 1 : -1;
		const startX = edge.parent === "base" ? x0 + sign * GEO.nodeRadius : x0;
		horizontals.push({
			y: nodeY(edge.toRow),
			x1: Math.min(startX, laneX),
			x2: Math.max(startX, laneX),
		});
		if (nodeById.get(edge.fromId)?.isTrunk) {
			horizontals.push({
				y: nodeY(edge.fromRow),
				x1: Math.min(x0, laneX),
				x2: Math.max(x0, laneX),
			});
		}
	}
	const crossesHorizontal = (laneX: number, y: number): boolean =>
		horizontals.some(
			(h) =>
				h.y === y &&
				h.x1 < laneX + GEO.nodeRadius + 2 &&
				h.x2 > laneX - GEO.nodeRadius - 2,
		);
	for (const node of nodes) {
		const laneX = nodeX(node.lane, laneCount);
		if (!crossesHorizontal(laneX, node.avatarY)) continue;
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
		for (let step = 1; step <= 20; step += 1) {
			const offset = (20 + 28 * Math.floor((step - 1) / 2)) * (step % 2 === 1 ? 1 : -1);
			const candidate = mid + offset;
			if (candidate < minY || candidate > maxY) {
				continue;
			}
			if (crossesHorizontal(laneX, candidate)) continue;
			const collides = nodes.some(
				(other) =>
					other !== node &&
					Math.hypot(nodeX(other.lane, laneCount) - laneX, other.avatarY - candidate) <
						2 * GEO.nodeRadius + 2,
			);
			if (collides) continue;
			node.avatarY = candidate;
			break;
		}
	}

	// Dot colors per row on main: the starts of the row edit's children plus
	// the row edit's own end — but only when that end actually reaches main
	// (merged edits). A stopped branch ends on its own lane, so its row gets
	// no main dot unless a child starts there. Shared points get a
	// multicolor conic dot; rows with no colors get no dot at all.
	const rowColors: FieldGroup[][] = Array.from({ length: baseRow }, () => []);
	for (const node of nodes) {
		if (node.isTrunk) rowColors[node.row].push(node.primaryGroup);
	}
	for (const edge of edges) {
		if (edge.parent === "node") rowColors[edge.toRow].push(edge.group);
	}

	const presentGroups = GROUP_ORDER.filter((group) =>
		nodes.some((node) => node.groups.includes(group)),
	);

	return {
		nodes,
		edges,
		laneCount,
		baseRow,
		rowColors,
		presentGroups,
	};
};
