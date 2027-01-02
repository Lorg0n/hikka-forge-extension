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
	 * Latest known publications by field at creation, newest first. */
	parentIds: number[];
	fieldParents: Record<string, number>;
	intervening: Map<string, number>;
	/** Accepted edits merge back into the main line. */
	isTrunk: boolean;
	lane: number;
	row: number;
	/** Separate integration event only when other work intervenes. */
	mergeRow?: number;
}

export interface EditGraphEdge {
	fromId: number;
	fromLane: number;
	dotExtent: number;
	closureRow?: number;
	fromRow: number;
	toLane: number;
	toRow: number;
	mergeRow?: number;
}

export interface EditGraph {
	/** Newest first, matching row order. */
	nodes: EditGraphNode[];
	edges: EditGraphEdge[];
	leftLane: number;
	rightLane: number;
	/** Row index of the virtual base node (below the oldest edit). */
	baseRow: number;
	/** Groups present anywhere in the graph (for the legend). */
	presentGroups: FieldGroup[];
}

/** Shared geometry so layout and rendering always agree. */
const COMMIT_STEP = 50;
export const GEO = {
	nodeSize: 34,
	nodeRadius: 17,
	dotSize: 10,
	laneWidth: 24,
	rowHeight: 2 * COMMIT_STEP,
	commitStep: COMMIT_STEP,
	padY: 76,
} as const;

const sidePadding = 28;
export const graphWidth = (left: number, right: number) => 2 * sidePadding + (right - left) * GEO.laneWidth;

/** A lane is a signed distance from main, measured in lane widths. */
export const nodeX = (lane: number, leftLane: number): number =>
	sidePadding + (lane - leftLane) * GEO.laneWidth;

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

/** Missing snapshots still expose touched keys, identical snapshots change nothing. */
export const getChangedFields = (edit: EditListItem): string[] => {
	const before = edit.before ?? {};
	const after = edit.after ?? {};
	const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
	return [...keys].filter((key) => !valueEquals(before[key], after[key]));
};

/** Group and status filters intersect. Hover never changes which fields match. */
export const matchingGroups = (node: EditGraphNode, groups: FieldGroup[], statuses: string[]) => {
	if (statuses.length && !statuses.includes(node.edit.status)) return [];
	return groups.length ? node.groups.filter(group => groups.includes(group)) : node.groups;
};

/** Follow each selected field independently through multi-field edits. */
export const getEditLineage = (nodes: ReadonlyMap<number, EditGraphNode>, id: number) => {
	const lineage = new Set([id]);
	const selected = nodes.get(id);
	for (const previous of selected?.intervening.values() ?? []) lineage.add(previous);
	for (const field of selected?.fields ?? []) {
		let node = selected;
		while (node) {
			const parent: EditGraphNode | undefined = nodes.get(node.fieldParents[field]);
			if (!parent || parent.row <= node.row) break;
			lineage.add(parent.edit.edit_id);
			node = parent;
		}
	}
	return lineage;
};

// Hikka exposes no separate accepted_at. Never place an update before creation.
const updatedAt = (edit: EditListItem) => Math.max(edit.created, edit.updated || edit.created);

// Each additional group expands the row evenly above and below its label.
const dotExtent = (count: number) => (count - 1) * GEO.commitStep / 2;

export const groupDotOffsets = (count: number): number[] =>
	Array.from({ length: count }, (_, index) => dotExtent(count) - index * GEO.commitStep);

/** Anchor each color to its dot, independent of the branch's review duration. */
export const branchStops = (groups: FieldGroup[]) =>
	groups.map((group, index) => ({
		group,
		color: getGroupColor(group),
		offset: index / Math.max(1, groups.length - 1),
	}));

export const branchPathsD = (edge: EditGraphEdge, leftLane: number): string => {
	const x = nodeX(edge.fromLane, leftLane);
	const start = nodeY(edge.toRow);
	const origin = nodeX(edge.toLane, leftLane);
	const main = nodeX(0, leftLane);
	// Mostly straight diagonals with a short rounded shoulder at the lane.
	const dx = Math.sign(x - origin);
	const fork = dx === 0 ? `M ${x} ${start}`
		: `M ${origin} ${start} L ${x - dx * 3} ${start - 23} Q ${x} ${start - 25} ${x} ${start - 28}`;
	if (edge.closureRow !== undefined) return `${fork} V ${nodeY(edge.closureRow)}`;
	if (edge.mergeRow === undefined) return `${fork} V ${nodeY(edge.fromRow) - edge.dotExtent}`;
	const end = nodeY(edge.mergeRow);
	return `${fork} V ${end + 28} Q ${x} ${end + 25} ${x - 3} ${end + 23} L ${main} ${end}`;
};

export const hasEndMarker = (status: EditListItem["status"]) => status === "closed" || status === "denied";

export const buildEditGraph = (edits: EditListItem[]): EditGraph => {
	const prepared = [...new Map(edits.map(edit => [edit.edit_id, edit])).values()]
		.sort((a, b) => b.created - a.created || b.edit_id - a.edit_id)
		.map(edit => ({ edit, fields: getChangedFields(edit) }));
	const nodes: EditGraphNode[] = prepared.map(({ edit, fields }) => ({
		edit, fields, parentIds: [], fieldParents: Object.create(null),
		groups: fields.length ? sortGroups(fields.map(getFieldGroup)) : ["other"],
		intervening: new Map(),
		isTrunk: edit.status === "accepted",
		row: 0, lane: 0,
	}));

	const byId = new Map(nodes.map(node => [node.edit.edit_id, node]));
	// Adjacent create/update pairs share a row.
	const events = nodes.flatMap(node => {
		const created = { node, time: node.edit.created, merge: false };
		return node.isTrunk ? [created, { node, time: updatedAt(node.edit), merge: true }] : [created];
	}).sort((a, b) => b.time - a.time || b.node.edit.edit_id - a.node.edit.edit_id ||
		Number(b.merge) - Number(a.merge));
	// Replay publication order independently of proposal creation order.
	const published = new Map<string, EditGraphNode>();
	const forks = new Map<string, EditGraphNode>();
	const sharedFork = new Map<EditGraphNode, EditGraphNode>();
	for (const { node, merge } of [...events].reverse()) {
		const { before, after } = node.edit;
		if (!merge) {
			const parents = new Set<number>();
			const origins = new Set<EditGraphNode>();
			for (const field of node.fields) {
				const previous = published.get(field);
				const id = previous?.edit.edit_id ?? BASE_ID;
				node.fieldParents[field] = id;
				if (previous) parents.add(id);
				const first = forks.get(field);
				if (first) origins.add(first);
				else forks.set(field, node);
			}
			node.parentIds = [...parents].sort((a, b) =>
				updatedAt(byId.get(b)!.edit) - updatedAt(byId.get(a)!.edit) || b - a);
			if (!parents.size) node.parentIds.push(BASE_ID);
			if (origins.size === 1) sharedFork.set(node, [...origins][0]);
			continue;
		}

		// Hikka rebuilds "before" at acceptance, so it can verify the
		// preceding publication but cannot identify the author's draft base.
		for (const field of node.fields) {
			const previous = published.get(field);
			if (previous && updatedAt(previous.edit) > node.edit.created &&
				updatedAt(previous.edit) < updatedAt(node.edit) &&
				before && Object.hasOwn(before, field) &&
				valueEquals(previous.edit.after?.[field], before[field])) {
				node.intervening.set(field, previous.edit.edit_id);
			}
			if (after && Object.hasOwn(after, field)) published.set(field, node);
			else published.delete(field);
		}
		// A new published revision ends the current set of parallel forks.
		forks.clear();
	}
	let baseRow = 0;
	for (const [index, event] of events.entries()) {
		if (!event.merge) {
			const extra = dotExtent(event.node.groups.length) / GEO.rowHeight;
			if (hasEndMarker(event.node.edit.status)) baseRow += GEO.commitStep / GEO.rowHeight;
			event.node.row = baseRow + extra;
			baseRow += 1 + 2 * extra;
		} else if (events[index + 1]?.node !== event.node) {
			event.node.mergeRow = baseRow++;
		}
	}

	const edges: EditGraphEdge[] = [];
	const starts = new Map<EditGraphNode, number>();
	// The visual fork represents the state at creation. Field provenance can
	// be much older and is traced independently when selecting a commit.
	for (const node of [...nodes].reverse()) {
		const sibling = sharedFork.get(node);
		// Short reviews fork and rejoin within one row. Overlapping
		// reviews retain their lane up to the separate integration event.
		const extent = dotExtent(node.groups.length);
		const reach = (extent + GEO.commitStep) / GEO.rowHeight;
		const toRow = (sibling && starts.get(sibling)) ?? node.row + reach;
		starts.set(node, toRow);
		const mergeRow = node.isTrunk ? node.mergeRow ?? node.row - reach : undefined;
		edges.push({
			dotExtent: extent,
			closureRow: hasEndMarker(node.edit.status) ? node.row - reach : undefined,
			fromId: node.edit.edit_id, fromRow: node.row, fromLane: node.lane,
			toRow, toLane: 0, mergeRow,
		});
	}
	// Pack long spans first. Compact neighbours may share a main junction.
	const top = (edge: EditGraphEdge) => edge.mergeRow ?? edge.closureRow ?? edge.fromRow - edge.dotExtent / GEO.rowHeight;
	const span = (edge: EditGraphEdge) => edge.toRow - top(edge);
	const lanes: EditGraphEdge[][] = [];
	for (const edge of [...edges].sort((a, b) => span(b) - span(a))) {
		let lane = lanes.findIndex(items => items.every(other =>
			top(edge) >= other.toRow || top(other) >= edge.toRow));
		if (lane < 0) lane = lanes.push([]) - 1;
		lanes[lane].push(edge);
		edge.fromLane = lane + 1;
		byId.get(edge.fromId)!.lane = edge.fromLane;
	}
	return {
		nodes, edges: edges.reverse(), baseRow, leftLane: 0, rightLane: lanes.length,
		presentGroups: sortGroups(nodes.flatMap(node => node.groups)),
	};
};
