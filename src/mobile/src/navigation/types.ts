export type AppTabParamList = {
  HomeTab: undefined;
  ExploreTab: undefined;
  MessagesTab: undefined;
  PortfolioTab: undefined;
  ProfileTab: { userId?: number } | undefined;
};

export type RootStackParamList = {
  MainTabs: undefined;
  CreatePost: undefined;
  ModerationQueue: undefined;
  Notifications: undefined;
  PostDetail: { postId: number; focusCommentId?: number };
  ChatRoom: { conversationId: number };
  UserProfile: { userId: number };
};
