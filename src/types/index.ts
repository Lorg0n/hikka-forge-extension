import { CONTENT_TYPE_URL } from "@/constants";

export interface ApiErrorResponse {
    timestamp?: string;
    status?: number;
    error: string;
    message?: string;
    path?: string;
    details?: unknown;
}

export interface CommentItem {
    text: string;
    voteScore: number;
    totalReplies: number;
    createdAt: string;
    authorUsername: string;
    authorAvatarUrl: string;
    contentSlug: string;
    contentTitle: string;
    contentImageUrl: string | null;
    contentType: keyof typeof CONTENT_TYPE_URL;
}


export interface UserCommentsApiResponse {
    content: CommentItem[];
    totalElements: number;
    totalPages: number;
    currentPage: number;
    last: boolean;
}

export interface SimilarAnimeItem {
    slug: string;
    title: string;
    imageUrl: string;
    year: number;
    score: number;
    similarityScore: number;
}

export interface SimilarAnimeApiResponse {
    content: SimilarAnimeItem[];
    totalElements: number;
    totalPages: number;
    currentPage: number;
    last: boolean;
}

export interface SimilarMangaItem {
    slug: string;
    title: string;
    imageUrl: string;
    year: number;
    score: number;
    chapters: number | null;
    volumes: number | null;
    similarityScore: number;
}

export interface SimilarMangaApiResponse {
    content: SimilarMangaItem[];
    totalElements: number;
    totalPages: number;
    currentPage: number;
    last: boolean;
}

export type SimilarContentType = 'anime' | 'manga';
export type SimilarContentItem = SimilarAnimeItem | SimilarMangaItem;
export type SimilarContentApiResponse =
    | SimilarAnimeApiResponse
    | SimilarMangaApiResponse;
export type ForgeContentDetails = ForgeAnimeDetails | ForgeMangaDetails;

export type CommunityMediaKind = 'VIDEO' | string;
export type CommunityMediaPlatform = 'YOUTUBE' | string;

export interface CommunityMediaItem {
    id: number;
    kind: CommunityMediaKind;
    platform: CommunityMediaPlatform;
    title: string;
    author: string | null;
    thumbnailUrl: string | null;
    url: string;
    provider: string;
    sourceUrl: string | null;
    publishedAt: string | null;
    discoveredAt: string;
}

export interface CommunityMediaApiResponse {
    content: CommunityMediaItem[];
    currentPage: number;
    last: boolean;
    totalElements: number;
    totalPages: number;
}

export interface SortInfo {
    empty: boolean;
    sorted: boolean;
    unsorted: boolean;
}

export interface Pageable {
    pageNumber: number;
    pageSize: number;
    sort: SortInfo;
    offset: number;
    paged: boolean;
    unpaged: boolean;
}

export interface ForgeAnimeDetails {
    slug: string;
    titleEn: string;
    titleUa: string;
    titleNative: string;
    synonyms: string[];
    imageUrl: string;
    synopsis: string;
    synopsisUa: string;
    score: number;
    scoredBy: number;
    hikkaScore: number;
    hikkaScoredBy: number;
    malId: number;
}

export interface ForgeMangaDetails {
    slug: string;
    titleEn: string;
    titleUa: string;
    titleNative: string;
    synonyms: string[];
    imageUrl: string;
    synopsis: string;
    synopsisUa: string;
    mediaType: string;
    status: string;
    chapters: number | null;
    volumes: number | null;
    score: number;
    scoredBy: number;
    hikkaScore: number;
    hikkaScoredBy: number;
    malId: number;
}

export interface WeeklyTopAnimeItem {
    slug: string;
    title: string;
    poster: string;
    mal_id: number;
    current_rank: number;
    previous_rank: number | null; 
    rank_change: number | null;   
    current_score: number;
    new_voters: number;
    voter_growth_pct: number;
    hot_score: number;
}

export interface WeeklyTopAnimeApiResponse {
    content: WeeklyTopAnimeItem[];
    totalElements: number;
    totalPages: number;
    currentPage: number;
    last: boolean;
}

export type RecommendationContentType = 'anime' | 'manga';

export interface RecommendationItem {
    slug: string;
    title: string;
    imageUrl: string;
    year: number;
    score: number;
    similarityScore: number;

    episodesReleased: number;
    episodesTotal: number;

    chapters: number | null;
    volumes: number | null;
}

export interface UserRecommendationsApiResponse {
    content: RecommendationItem[];
    totalElements: number;
    totalPages: number;
    currentPage: number;
    last: boolean;
}

export interface AuthCallbackResponse {
    expires: number;
    secret: string;
}

export type FranchiseContentType = 'anime' | 'manga' | 'novel';

export interface GraphNode {
    id: string;
    type: FranchiseContentType;
    slug: string;
    title: string;
    imageUrl: string;
    year: number;
    status: string;
    format: string;
}

export interface GraphEdge {
    source: string;
    target: string;
    relationType: string;
}

export interface FranchiseGraphResponse {
    nodes: GraphNode[];
    edges: GraphEdge[];
}
