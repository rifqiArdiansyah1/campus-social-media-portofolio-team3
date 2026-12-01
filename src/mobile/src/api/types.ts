import { components } from './types.generated';

export type Schemas = components['schemas'];

// Auth & Users
export type LoginRequest = Schemas['LoginRequest'];
export type RegisterRequest = Schemas['RegisterRequest'];
export type TokenResponse = Schemas['TokenResponse'];
export type MyProfileResponse = Schemas['MyProfileResponse'];
export type UserProfileResponse = Schemas['UserProfileResponse'];
export type PublicProfileResponse = Schemas['PublicProfileResponse'];
export type UpdateProfileRequest = Schemas['UpdateProfileRequest'];
export type UserRole = 'mahasiswa' | 'moderator' | 'admin';

// Posts & Feeds
export type PostFeedResponse = Schemas['PostFeedResponse'];
export type PostDetailResponse = Schemas['PostDetailResponse'];
export type PostCreate = Schemas['PostCreate'];
export type PostSkillTagResponse = Schemas['PostSkillTagResponse'];

// Likes & Comments (v2.0.0)
export type PostLikeStatusResponse = Schemas['PostLikeStatusResponse'];
export type PostLikerItemResponse = Schemas['PostLikerItemResponse'];
export type PostLikerListResponse = Schemas['PostLikerListResponse'];
export type CommentAuthorResponse = Schemas['CommentAuthorResponse'];
export type CommentCreateRequest = Schemas['CommentCreateRequest'];
export type CommentUpdateRequest = Schemas['CommentUpdateRequest'];
export type CommentDetailResponse = Schemas['CommentDetailResponse'];
export type CommentStatus = NonNullable<CommentDetailResponse['status']>;
export type CommentThreadResponse = Schemas['CommentThreadResponse'];
export type CommentRepliesResponse = Schemas['CommentRepliesResponse'];
export type CommentModerationQueueItemResponse = Schemas['CommentModerationQueueItemResponse'];
export type CommentDecisionRequest = Schemas['CommentDecisionRequest'];
export type CommentTakedownRequest = Schemas['CommentTakedownRequest'];

// Portfolio & SKPI
export type PortfolioPublicResponse = Schemas['PortfolioPublicResponse'];
export type PortfolioDetailResponse = Schemas['PortfolioDetailResponse'];
export type PortfolioCreate = Schemas['PortfolioCreate'];
export type SkpiSummaryResponse = Schemas['SkpiSummaryResponse'];
export type PortfolioReviewRequest = Schemas['PortfolioReviewRequest'];
export type SkpiCategoryBreakdown = Schemas['SkpiCategoryBreakdown'];
export type SkpiTranscriptItemResponse = Schemas['SkpiTranscriptItemResponse'];
export type SkpiTranscriptPreviewResponse = Schemas['SkpiTranscriptPreviewResponse'];
export type SkpiTranscriptStudentInfo = Schemas['SkpiTranscriptStudentInfo'];
export type SkpiTranscriptVerifyResponse = Schemas['SkpiTranscriptVerifyResponse'];

// Search, Recommendations & Bookmarks (v2.0.0)
export type SearchResponse = Schemas['SearchResponse'];
export type StudentSearchResult = Schemas['StudentSearchResult'];
export type PostSearchResult = Schemas['PostSearchResult'];
export type PortfolioSearchResult = Schemas['PortfolioSearchResult'];
export type RecommendationItem = Schemas['RecommendationItem'];
export type RecommendationResponse = Schemas['RecommendationResponse'];
export type BookmarkItemResponse = Schemas['BookmarkItemResponse'];
export type BookmarkListResponse = Schemas['BookmarkListResponse'];
export type BookmarkStatusResponse = Schemas['BookmarkStatusResponse'];
export type BookmarkUpsertRequest = Schemas['BookmarkUpsertRequest'];
export type CollaborationMessageMode = Schemas['BookmarkItemResponse']['message_mode'];

// Dashboard
export type DashboardSummaryResponse = Schemas['DashboardSummaryResponse'];
export type StudentDashboardSummary = Schemas['StudentDashboardSummary'];
export type ModeratorDashboardSummary = Schemas['ModeratorDashboardSummary'];
export type AdminDashboardSummary = Schemas['AdminDashboardSummary'];

// Moderation & Reports (v1 + v2 Polymorphic)
export type ModerationSummaryResponse = Schemas['ModerationSummaryResponse'];
export type ModerationDecisionRequest = Schemas['ModerationDecisionRequest'];
export type ModerationQueueItemResponse = Schemas['ModerationQueueItemResponse'];
export type ReviewQueueItemResponse = Schemas['ReviewQueueItemResponse'];
export type ReviewQueueListResponse = Schemas['ReviewQueueListResponse'];
export type ReportedPostBrief = Schemas['ReportedPostBrief'];
export type ReportedCommentBrief = Schemas['ReportedCommentBrief'];
export type ReportedMessageBrief = Schemas['ReportedMessageBrief'];
export type ReportedMessageContextItem = Schemas['ReportedMessageContextItem'];
export type ReportCreate = Schemas['ReportCreate'];
export type ReportActionRequest = Schemas['ReportActionRequest'];
export type ReportResponse = Schemas['ReportResponse'];

// Friendships & Blocks
export type FriendshipResponse = Schemas['FriendshipResponse'];
export type FriendshipDetailResponse = Schemas['FriendshipDetailResponse'];
export type FriendshipListResponse = Schemas['FriendshipListResponse'];
export type FriendUserSummary = Schemas['FriendUserSummary'];
export type FriendListResponse = Schemas['FriendListResponse'];
export type FriendshipStatusUpdate = Schemas['FriendshipStatusUpdate'];
export type UserBlockResponse = Schemas['UserBlockResponse'];

// Direct Messages & WebSocket (v2.0.0)
export type ConversationParticipantBrief = Schemas['ConversationParticipantBrief'];
export type ConversationContextBrief = Schemas['ConversationContextBrief'];
export type ConversationSummaryResponse = Schemas['ConversationSummaryResponse'];
export type ConversationListResponse = Schemas['ConversationListResponse'];
export type MessageAttachmentBrief = Schemas['MessageAttachmentBrief'];
export type MessageDetailResponse = Schemas['MessageDetailResponse'];
export type ConversationMessagesResponse = Schemas['ConversationMessagesResponse'];
export type DirectMessageStartRequest = Schemas['DirectMessageStartRequest'];
export type MessageCreateRequest = Schemas['MessageCreateRequest'];
export type ConversationMarkReadRequest = Schemas['ConversationMarkReadRequest'];
export type ConversationMarkReadResponse = Schemas['ConversationMarkReadResponse'];
export type ConversationActionResponse = Schemas['ConversationActionResponse'];
export type WsAuthFrame = Schemas['WsAuthFrame'];
export type WsPingFrame = Schemas['WsPingFrame'];
export type WsReadFrame = Schemas['WsReadFrame'];
export type WsClientFrame = Schemas['WsClientFrame'];
export type WsAuthOkEvent = Schemas['WsAuthOkEvent'];
export type WsPongEvent = Schemas['WsPongEvent'];
export type WsMessageNewEvent = Schemas['WsMessageNewEvent'];
export type WsConversationUpdatedEvent = Schemas['WsConversationUpdatedEvent'];
export type WsConversationReadEvent = Schemas['WsConversationReadEvent'];
export type WsConversationUnavailableEvent = Schemas['WsConversationUnavailableEvent'];
export type WsErrorEvent = Schemas['WsErrorEvent'];
export type WsServerFrame = Schemas['WsServerFrame'];

// Notifications
export type NotificationResponse = Schemas['NotificationResponse'];
export type UnreadCountResponse = Schemas['UnreadCountResponse'];
