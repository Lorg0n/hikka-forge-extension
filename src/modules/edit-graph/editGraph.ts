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
	/** Row index, 0 is the newest edit. */
	row: number;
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
	/** Primary forks shape the branch; secondary ones are dashed cross-links. */
	primary: boolean;
	/** Group of the child node, used for the edge color. */
	group: FieldGroup;
	/**
	 * Where the fork starts: a side node, the main line at the parent's row
	 * (accepted parents merge there), or the base node.
	 */
	parent: "node" | "spine" | "base";
	/** Vertical offset (px) of this branch's own start dot on the main line. */
	startDy: number;
	/** Vertical offset (px) of the gap crossing for this branch. */
	gapDy: number;
}

export interface EditGraph {
	/** Newest first, matching row order. */
	nodes: EditGraphNode[];
	edges: EditGraphEdge[];
	laneCount: number;
	/** Lane of the main line — always 0, the centered cell. */
	trunkLane: number;
	/** Accepted edit ids in row order — the main line. */
	trunkIds: number[];
	/** Row index of the virtual base node (below the oldest edit). */
	baseRow: number;
	/** Side nodes no other side node builds upon (branch tips). */
	sideTipIds: Set<number>;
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
	stubSegment: 5,
	stubSegments: 4,
	cornerRadius: 8,
	dotRadius: 3.5,
	/** Dots on the main line sit on this fixed lattice, independent of edit times. */
	latticeStep: 14,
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
 * Every per-field parent is kept: an edit touching several fields can build
 * on several lines at once. The inference is a heuristic — the API does not
 * store explicit dependencies between edits.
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
export interface Route {
	fromLane: number;
	fromRow: number;
	toLane: number;
	toRow: number;
	parent: "node" | "spine" | "base";
	startDy: number;
	gapDy: number;
}

/**
 * Node parent: leaves the parent node from its side, runs horizontally along
 * the parent's row (only the parent node exists there — rows are unique per
 * node), then climbs the child's exclusive lane.
 *
 * Spine/base parent: starts at this branch's own dot on the main line
 * (startDy), extends along the main line to this branch's gap slot (gapDy),
 * crosses through the inter-row gap — node circles only occupy ±nodeRadius
 * around row centers, so a horizontal inside the gap can never touch a
 * circle on any lane — then climbs the child's exclusive lane.
 *
 * Every vertical ends at the child's TOP edge, so branch lines visibly run
 * through their nodes instead of stopping at them.
 */
export const routePathD = (route: Route, laneCount: number): string => {
	const px = nodeX(route.toLane, laneCount);
	const py = nodeY(route.toRow);
	const cx = nodeX(route.fromLane, laneCount);
	const cy = nodeY(route.fromRow);
	const r = GEO.nodeRadius;
	const corner = GEO.cornerRadius;

	if (route.parent === "node" && route.fromLane === route.toLane) {
		return `M ${px} ${py - r} L ${cx} ${cy - r}`;
	}

	if (route.parent === "node") {
		const sign = cx > px ? 1 : -1;
		const sx = px + sign * r;
		return [
			`M ${sx} ${py}`,
			`L ${cx - sign * corner} ${py}`,
			`Q ${cx} ${py} ${cx} ${py - corner}`,
			`L ${cx} ${cy - r}`,
		].join(" ");
	}

	// Spine or base parent: own start dot, extended tick along the main line,
	// gap crossing, then up the child's lane through the node.
	const startY = py + route.startDy;
	const gapY = py + route.gapDy;
	const sign = cx > px ? 1 : -1;
	return [
		`M ${px} ${startY}`,
		`L ${px} ${gapY}`,
		`L ${cx - sign * corner} ${gapY}`,
		`Q ${cx} ${gapY} ${cx} ${gapY - corner}`,
		`L ${cx} ${cy - r}`,
	].join(" ");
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
		};
	});

	// Nodes without any inferred parent fork from the initial state.
	for (const node of nodes) {
		if (node.parentIds.length === 0) {
			node.parentIds = [BASE_ID];
		}
	}

	const trunkIds = nodes.filter((node) => node.isTrunk).map((node) => node.edit.edit_id);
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
	const sideTipIds = new Set(
		nodes.filter((node) => !node.isTrunk).map((node) => node.edit.edit_id),
	);
	for (const node of nodes) {
		node.parentIds.forEach((parentId, index) => {
			const parentNode = parentId === BASE_ID ? undefined : nodeById.get(parentId);
			// Accepted parents merge into the main line at their row, so children
			// fork from that merge point on the spine; other parents fork from
			// their own node; parentless edits fork from the base node.
			const parentKind: EditGraphEdge["parent"] =
				parentId === BASE_ID
					? "base"
					: parentNode?.isTrunk
						? "spine"
						: "node";
			const toLane = parentKind === "node" ? (parentNode?.lane ?? 0) : 0;
			const toRow =
				parentId === BASE_ID ? baseRow : (parentNode?.row ?? baseRow);
			if (parentKind === "node" && parentId !== BASE_ID) sideTipIds.delete(parentId);
			edges.push({
				fromId: node.edit.edit_id,
				toId: parentId,
				fromLane: node.lane,
				toLane,
				fromRow: node.row,
				toRow,
				primary: index === 0,
				group: node.primaryGroup,
				parent: parentKind,
				startDy: 0,
				gapDy: 0,
			});
		});
	}

	/**
	 * Every branch that starts on the main line gets its own start dot on a
	 * fixed lattice (rowHeight / 4), so dot spacing is perfectly even and does
	 * not depend on when edits happened. Merge dots already sit on lattice
	 * points (row centers); start dots take the nearest free lattice point and
	 * march upward on collisions — longer queues simply extend along the line.
	 * Gap crossings keep four slots inside the inter-row gap; dashed secondary
	 * links start at the parent row itself.
	 */
	const gapGroups = new Map<number, number>();
	for (const edge of edges) {
		if (edge.parent === "node") continue;
		if (!edge.primary) {
			edge.gapDy = -GEO.rowHeight / 2;
			continue;
		}
		const slot = gapGroups.get(edge.toRow) ?? 0;
		gapGroups.set(edge.toRow, slot + 1);
		edge.gapDy = -(21 + (slot % 4) * 5);
	}

	const anchorY = nodeY(0);
	const step = GEO.latticeStep;
	const snapToLattice = (y: number): number =>
		anchorY + Math.round((y - anchorY) / step) * step;
	// Merge dots occupy row centers first; start dots avoid them and the base circle.
	const placedDotYs = new Set<number>(
		nodes.filter((node) => node.isTrunk).map((node) => nodeY(node.row)),
	);
	const baseY = nodeY(baseRow);
	const spineForks = edges
		.filter((edge) => edge.primary && edge.parent !== "node")
		.map((edge) => ({
			edge,
			desired:
				nodeY(edge.toRow) +
				(edge.parent === "base" ? -(GEO.nodeRadius + 10) : -13),
		}))
		.sort((a, b) => a.desired - b.desired || a.edge.fromRow - b.edge.fromRow);
	for (const fork of spineForks) {
		let y = snapToLattice(fork.desired);
		while (
			y > GEO.padY * 0.3 + 4 &&
			(placedDotYs.has(y) || Math.abs(y - baseY) <= GEO.nodeRadius + 5)
		) {
			y -= step;
		}
		placedDotYs.add(y);
		fork.edge.startDy = y - nodeY(fork.edge.toRow);
	}

	const trunkLane = 0;

	const presentGroups = GROUP_ORDER.filter((group) =>
		nodes.some((node) => node.groups.includes(group)),
	);

	return {
		nodes,
		edges,
		laneCount,
		trunkLane,
		trunkIds,
		baseRow,
		sideTipIds,
		presentGroups,
	};
};
