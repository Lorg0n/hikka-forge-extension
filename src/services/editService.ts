import { logger } from "@/utils/logger";
import { HIKKA_API_BASE } from "@/constants";
import type { ApiErrorResponse } from "@/types";

export type EditStatus = "pending" | "accepted" | "denied" | "closed" | (string & {});

export interface EditUser {
	reference: string;
	username: string;
	avatar: string | null;
	role?: string;
}

export interface EditContentRef {
	slug: string;
	title_en?: string | null;
	title_ua?: string | null;
	title_original?: string | null;
}

export interface EditListItem {
	content_type: string;
	status: EditStatus;
	created: number;
	updated: number;
	description: string;
	edit_id: number;
	moderator: EditUser | null;
	author: EditUser;
	before: Record<string, unknown> | null;
	system_edit: boolean;
	after: Record<string, unknown> | null;
	content: EditContentRef;
}

export interface EditListResponse {
	pagination: {
		total: number;
		pages: number;
		page: number;
	};
	list: EditListItem[];
}

export interface ContentEditsResult {
	edits: EditListItem[];
	/** True when the API holds more pages than were fetched. */
	truncated: boolean;
	total: number;
}

const MAX_EDIT_PAGES = 20;

const fetchEditListPage = async (
	contentType: string,
	slug: string,
	page: number,
): Promise<EditListResponse> => {
	const url = new URL(`${HIKKA_API_BASE}/edit/list`);
	url.searchParams.append("page", page.toString());

	const response = await fetch(url.toString(), {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			accept: "application/json",
		},
		body: JSON.stringify({ content_type: contentType, slug }),
	});

	if (!response.ok) {
		let errorMessage = `HTTP error! status: ${response.status}`;
		try {
			const errorData: ApiErrorResponse = await response.json();
			if (errorData && errorData.message) {
				errorMessage = errorData.message;
			} else if (errorData && errorData.error) {
				errorMessage = errorData.error;
			}
		} catch (error) {
			logger.error("Failed to parse edit list error response:", error);
		}
		throw new Error(errorMessage);
	}

	return response.json() as Promise<EditListResponse>;
};

/**
 * Fetches every page of the edit list for one content item. The API paginates
 * newest-first with a fixed page size, so pages are requested sequentially
 * until the list is exhausted or the safety cap is hit.
 */
export const fetchContentEdits = async (
	contentType: string,
	slug: string,
): Promise<ContentEditsResult> => {
	const edits: EditListItem[] = [];
	let page = 1;
	let pages = 1;
	let total = 0;

	do {
		const response = await fetchEditListPage(contentType, slug, page);
		edits.push(...response.list);
		pages = response.pagination.pages;
		total = response.pagination.total;
		page += 1;
	} while (page <= pages && page <= MAX_EDIT_PAGES && edits.length < total);

	return {
		edits,
		truncated: edits.length < total,
		total,
	};
};
