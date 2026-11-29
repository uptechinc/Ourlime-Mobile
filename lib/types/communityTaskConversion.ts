export type CommunityTaskProjectPage = {
  projects: { id: string; name: string }[];
  cursor: string | null;
};

export type CommunityTaskConversionInput = { communityId: string; postId: string } & (
  { action: 'list_projects'; cursor?: string }
  | { action: 'create'; projectId: string; title: string; description: string; operationId: string; consent: true }
);

export type CommunityTaskConversionResult = CommunityTaskProjectPage | { projectId: string; taskId: string };
