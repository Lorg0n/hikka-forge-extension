import assert from "node:assert/strict";
import test from "node:test";
import { buildEditGraph, matchingGroups, getEditLineage, BASE_ID, branchPathsD, branchStops, groupDotOffsets, nodeY } from "../src/modules/edit-graph/editGraph.ts";

const edit = (edit_id, before, after, status = "accepted") =>
	({ edit_id, created: edit_id, before, after, status });

test("parallel proposals share a published source even with newer duplicate suggestions", () => {
	const { nodes } = buildEditGraph([
		edit(1, {}, { title: "A" }),
		...["pending", "denied", "closed"].map((status, i) => edit(i + 2, {}, { title: "A" }, status)),
		edit(5, { title: "A" }, { title: "B" }, "pending"),
		edit(6, { title: "A" }, { title: "C" }, "pending"),
		edit(7, { title: "B" }, { title: "D" }, "pending"),
	]);
	assert.deepEqual(nodes.slice(0, 3).map(n => n.parentIds), [[1], [1], [1]]);
});

test("closed and denied writes never become sources", () => {
	for (const status of ["closed", "denied"]) {
		const { nodes } = buildEditGraph([edit(1, {}, { x: 1 }, status), edit(2, { x: 1 }, { x: 2 })]);
		assert.deepEqual(nodes[0].parentIds, [BASE_ID]);
	}
});

test("one rendered branch retains every source and traces only relevant fields", () => {
	const { nodes, edges } = buildEditGraph([
		edit(4, { title: "B", synopsis: "S" }, { title: "C", synopsis: "T" }),
		edit(2, {}, { synopsis: "S" }),
		edit(1, {}, { title: "A" }),
		edit(3, { title: "A" }, { title: "B" }),
		edit(5, { synopsis: "T" }, { synopsis: "U" }),
	]);
	assert.deepEqual(nodes[1].parentIds, [3, 2]);
	assert.equal(edges.length, nodes.length);
	assert.equal(nodes[1].parentIds[0], 3);
	const byId = new Map(nodes.map(n => [n.edit.edit_id, n]));
	assert.deepEqual(getEditLineage(byId, 5), new Set([5, 4, 2]));
	assert.deepEqual(getEditLineage(byId, 4), new Set([4, 3, 2, 1]));
});

test("reverts supersede old matches and unchanged snapshots do not rewrite history", () => {
	const { nodes } = buildEditGraph([
		edit(1, null, { x: [1] }),
		edit(2, { x: [1] }, { x: null }),
		edit(3, { x: null }, { x: [1] }),
		edit(4, { x: [1] }, { x: [1] }),
		edit(5, { x: [1] }, null),
	].map(item => ({ ...item, created: 1 })));
	assert.deepEqual(nodes[1].fields, []);
	assert.deepEqual(nodes.map(n => n.parentIds), [[3], [BASE_ID], [2], [1], [BASE_ID]]);
});

test("overlapping reviews occupy separate lanes until their updates", () => {
	const a = { ...edit(1, {}, { title: "A" }), updated: 3 };
	const b = { ...edit(2, { title: "A" }, { title: "B" }), updated: 4 };
	const { nodes: [second, first], baseRow } = buildEditGraph([b, a, a]);
	assert.deepEqual([second.mergeRow, first.mergeRow, second.row, first.row, baseRow], [0, 1, 2, 3, 4]);
	assert.notEqual(first.lane, second.lane);
	assert.deepEqual(second.parentIds, [BASE_ID]);
});

test("last published matching value wins even when created earlier", () => {
	const { nodes } = buildEditGraph([
		{ ...edit(1, {}, { title: "A" }), updated: 5 },
		{ ...edit(2, {}, { title: "A" }), updated: 3 },
		edit(6, { title: "A" }, { title: "B" }),
	]);
	assert.deepEqual(nodes[0].parentIds, [1]);
	assert.ok(nodes[0].lane > 0);
});

test("a matching pending proposal is not a published parent", () => {
	const { nodes, edges } = buildEditGraph([
		edit(1, {}, { title: "A" }, "pending"),
		edit(2, { title: "A" }, { title: "B" }),
	]);
	assert.equal(edges[0].toLane, 0);
	assert.deepEqual(nodes[0].parentIds, [BASE_ID]);
	assert.ok(edges[0].mergeRow < nodes[0].row);
	assert.equal(nodes[1].mergeRow, undefined);
});

test("compact accepted branches return to main and reuse their lane", () => {
	const { edges } = buildEditGraph([
		edit(1, {}, { x: 1 }), edit(2, { x: 1 }, { x: 2 }), edit(3, {}, { y: 1 }, "denied"),
	]);
	const [denied, newest, oldest] = edges;
	assert.equal(denied.mergeRow, undefined);
	assert.ok(newest.fromLane > 0);
	assert.equal(newest.fromLane, oldest.fromLane);
	assert.equal(newest.toLane, 0);
	assert.ok(newest.mergeRow < newest.fromRow && newest.fromRow < newest.toRow);
	assert.equal(newest.toRow, oldest.mergeRow);
});

test("gradient colors follow the dots from the first field to the last", () => {
	for (const groups of [["title", "synopsis"], ["title", "synopsis", "synonyms"]]) {
		const stops = branchStops(groups);
		assert.deepEqual(stops.map(s => s.group), groups);
		assert.equal(new Set(stops.map(s => s.color)).size, groups.length);
		const offsets = groupDotOffsets(groups.length);
		for (const [i, stop] of stops.entries()) {
			assert.equal(offsets[0] + stop.offset * (offsets.at(-1) - offsets[0]), offsets[i]);
		}
	}
});

test("unmerged multi-field branch stops at the last dot", () => {
	const { edges: [edge] } = buildEditGraph([edit(1, {}, { title: "T", synopsis: "S", synonyms: [] }, "pending")]);
	assert.equal(edge.dotExtent, 50);
	assert.ok(branchPathsD(edge, 0).endsWith(`V ${nodeY(edge.fromRow) - 50}`));
});

test("every dot is one commit step from its neighbours, including fork and merge", () => {
	const { nodes, edges } = buildEditGraph([
		edit(1, {}, { title: "A" }),
		edit(2, {}, { title: "B", synopsis: "S", synonyms: [] }),
		edit(3, {}, { title: "C", synopsis: "T" }),
	]);
	for (const [i, edge] of edges.entries()) {
		const dots = groupDotOffsets(nodes[i].groups.length).map(offset => nodeY(edge.fromRow) + offset);
		const points = [nodeY(edge.toRow), ...dots, nodeY(edge.mergeRow)];
		for (let j = 1; j < points.length; j++) {
			assert.ok(Math.abs(points[j - 1] - points[j] - 50) < 1e-8);
		}
		if (i) assert.equal(edge.mergeRow, edges[i - 1].toRow);
	}
});

test("standalone merge and neighbouring fork are one full step apart", () => {
	const { edges } = buildEditGraph([
		{ ...edit(1, {}, { title: "A" }), updated: 3 },
		edit(2, {}, { synopsis: "B" }, "pending"),
		edit(4, {}, { title: "C", synonyms: [] }),
	]);
	assert.equal(nodeY(edges[2].mergeRow) - nodeY(edges[0].toRow), 50);
});

test("filter by matching fields within an edit and intersect with selected statuses", () => {
	const { nodes: [node] } = buildEditGraph([edit(1, {}, { title_ua: "A", synopsis_en: "B", synonyms: [] })]);
	assert.deepEqual(matchingGroups(node, [], []), node.groups);
	assert.deepEqual(matchingGroups(node, ["title:ua"], []), ["title:ua"]);
	assert.deepEqual(matchingGroups(node, ["title:ua", "synonyms"], ["accepted", "pending"]), ["title:ua", "synonyms"]);
	assert.deepEqual(matchingGroups(node, ["title:ua"], ["denied"]), []);
	assert.deepEqual(matchingGroups(node, ["title:en"], []), []);
	assert.deepEqual(matchingGroups(node, [], ["accepted"]), node.groups);
});

test("acceptance-time before verifies an intervening publication, not the creation base", () => {
	const { nodes, edges } = buildEditGraph([
		edit(1, {}, { title: "A" }),
		{ ...edit(2, { title: "C" }, { title: "B" }), updated: 6 },
		{ ...edit(3, { title: "A" }, { title: "C" }), updated: 4 },
	]);
	assert.equal(edges[0].toRow, edges[1].toRow);
	assert.deepEqual(nodes[1].parentIds, [1]);
	assert.equal(nodes[1].intervening.get("title"), 3);
	assert.equal(nodes[0].intervening.size, 0);
});

test("later longer branches take the inner lane even with incomplete snapshots", () => {
	const { nodes: [long, short] } = buildEditGraph([
		{ ...edit(1, { title: "A" }, { title: "B" }), updated: 3 },
		{ ...edit(2, null, { title: "C" }), updated: 5 },
	]);
	assert.ok(long.lane < short.lane);
	assert.equal(long.intervening.size, 0);
});
