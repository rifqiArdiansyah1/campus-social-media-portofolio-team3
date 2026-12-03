import type { components } from "./api.generated";

export type Schemas = components["schemas"];

// Dashboard & Summary
export type StudentDashboardSummary = Schemas["StudentDashboardSummary"];
export type ModeratorDashboardSummary = Schemas["ModeratorDashboardSummary"];
export type AdminDashboardSummary = Schemas["AdminDashboardSummary"];
export type ModerationSummaryResponse = Schemas["ModerationSummaryResponse"];
export type UnreadCountResponse = Schemas["UnreadCountResponse"];

// Notifications
export type NotificationResponse = Schemas["NotificationResponse"];

// Posts & Likes
export type PostDetailResponse = Schemas["PostDetailResponse"];
export type PostFeedResponse = Schemas["PostFeedResponse"];
export type PostAuthorResponse = Schemas["PostAuthorResponse"];
export type PostSkillTagResponse = Schemas["PostSkillTagResponse"];
export type PostLikeStatusResponse = Schemas["PostLikeStatusResponse"];
export type PostLikerItemResponse = Schemas["PostLikerItemResponse"];
export type PostLikerListResponse = Schemas["PostLikerListResponse"];

// Comments & Moderation
export type CommentAuthorResponse = Schemas["CommentAuthorResponse"];
export type CommentDetailResponse = Schemas["CommentDetailResponse"];
export type CommentThreadResponse = Schemas["CommentThreadResponse"];
export type CommentRepliesResponse = Schemas["CommentRepliesResponse"];
export type CommentModerationQueueItemResponse = Schemas["CommentModerationQueueItemResponse"];
export type CommentDecisionRequest = Schemas["CommentDecisionRequest"];
export type CommentDecisionResponse = Schemas["CommentDecisionResponse"];
export type ModerationQueueItemResponse = Schemas["ModerationQueueItemResponse"];
export type ModerationDecisionRequest = Schemas["ModerationDecisionRequest"];

// Reports & Audit
export type ReportCreate = Schemas["ReportCreate"];
export type ReportResponse = Schemas["ReportResponse"];
export type ReportActionRequest = Schemas["ReportActionRequest"];
export type ReportedPostBrief = Schemas["ReportedPostBrief"];
export type ReportedCommentBrief = Schemas["ReportedCommentBrief"];
export type ReportedMessageBrief = Schemas["ReportedMessageBrief"];
export type ReportedMessageContextItem = Schemas["ReportedMessageContextItem"];

// DM Hybrid & WebSocket Frames
export type ConversationParticipantBrief = Schemas["ConversationParticipantBrief"];
export type ConversationContextBrief = Schemas["ConversationContextBrief"];
export type ConversationSummaryResponse = Schemas["ConversationSummaryResponse"];
export type ConversationListResponse = Schemas["ConversationListResponse"];
export type ConversationMessagesResponse = Schemas["ConversationMessagesResponse"];
export type ConversationDirectStartResponse = Schemas["ConversationDirectStartResponse"];
export type ConversationActionResponse = Schemas["ConversationActionResponse"];
export type ConversationMarkReadRequest = Schemas["ConversationMarkReadRequest"];
export type ConversationMarkReadResponse = Schemas["ConversationMarkReadResponse"];
export type MessageAttachmentBrief = Schemas["MessageAttachmentBrief"];
export type MessageCreateRequest = Schemas["MessageCreateRequest"];
export type MessageDetailResponse = Schemas["MessageDetailResponse"];

export type WsAuthFrame = Schemas["WsAuthFrame"];
export type WsPingFrame = Schemas["WsPingFrame"];
export type WsReadFrame = Schemas["WsReadFrame"];
export type WsClientFrame = Schemas["WsClientFrame"];
export type WsAuthOkEvent = Schemas["WsAuthOkEvent"];
export type WsPongEvent = Schemas["WsPongEvent"];
export type WsMessageNewEvent = Schemas["WsMessageNewEvent"];
export type WsConversationUpdatedEvent = Schemas["WsConversationUpdatedEvent"];
export type WsConversationReadEvent = Schemas["WsConversationReadEvent"];
export type WsConversationUnavailableEvent = Schemas["WsConversationUnavailableEvent"];
export type WsErrorEvent = Schemas["WsErrorEvent"];
export type WsServerFrame = Schemas["WsServerFrame"];

// Bookmarks, Search, Recommendations, Profiles
export type BookmarkSkillBrief = Schemas["BookmarkSkillBrief"];
export type BookmarkItemResponse = Schemas["BookmarkItemResponse"];
export type BookmarkListResponse = Schemas["BookmarkListResponse"];
export type BookmarkStatusResponse = Schemas["BookmarkStatusResponse"];
export type BookmarkUpsertRequest = Schemas["BookmarkUpsertRequest"];
export type CollaborationMessageMode = BookmarkItemResponse["message_mode"];

export type PublicProfileResponse = Schemas["PublicProfileResponse"];
export type RecommendationItem = Schemas["RecommendationItem"];
export type RecommendationResponse = Schemas["RecommendationResponse"];
export type StudentSearchResult = Schemas["StudentSearchResult"];
export type PostSearchResult = Schemas["PostSearchResult"];

// Friendships & Blocks
export type FriendUserSummary = Schemas["FriendUserSummary"];
export type FriendListResponse = Schemas["FriendListResponse"];
export type FriendshipDetailResponse = Schemas["FriendshipDetailResponse"];
export type FriendshipListResponse = Schemas["FriendshipListResponse"];
export type BlockedUserSummary = Schemas["BlockedUserSummary"];
export type BlockedListResponse = Schemas["BlockedListResponse"];

// SKPI Official Transcript & Verify
export type SkpiCategoryBreakdown = Schemas["SkpiCategoryBreakdown"];
export type SkpiSummaryResponse = Schemas["SkpiSummaryResponse"];
export type SkpiTranscriptStudentInfo = Schemas["SkpiTranscriptStudentInfo"];
export type SkpiTranscriptItemResponse = Schemas["SkpiTranscriptItemResponse"];
export type SkpiTranscriptPreviewResponse = Schemas["SkpiTranscriptPreviewResponse"];
export type SkpiTranscriptVerifyResponse = Schemas["SkpiTranscriptVerifyResponse"];
