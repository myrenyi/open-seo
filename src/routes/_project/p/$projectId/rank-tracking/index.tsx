import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { RankTrackingDomainList } from "@/client/features/rank-tracking/RankTrackingDomainList";
import { RankTrackingConfigModal } from "@/client/features/rank-tracking/RankTrackingConfigModal";
import { RankTrackingAddKeywordsModal } from "@/client/features/rank-tracking/RankTrackingAddKeywordsModal";
import { RankTrackingBulkSetupModal } from "@/client/features/rank-tracking/RankTrackingBulkSetupModal";
import { RankCheckSpendsModal } from "@/client/features/rank-tracking/RankCheckSpendsModal";
import { toast } from "sonner";

export const Route = createFileRoute("/_project/p/$projectId/rank-tracking/")({
  component: RankTrackingIndex,
});

function RankTrackingIndex() {
  const { projectId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [showAddKeywords, setShowAddKeywords] = useState(false);
  const [showBulkSetup, setShowBulkSetup] = useState(false);
  const [showSpends, setShowSpends] = useState(false);

  const invalidateConfigs = () => {
    void queryClient.invalidateQueries({
      queryKey: ["rankTrackingConfigs", projectId],
    });
    void queryClient.invalidateQueries({
      queryKey: ["rankTrackingConfigSummaries", projectId],
    });
  };

  return (
    <>
      <RankTrackingDomainList
        projectId={projectId}
        onAddDomain={() => setShowConfigModal(true)}
        onAddKeywords={() => setShowAddKeywords(true)}
        onBulkSetup={() => setShowBulkSetup(true)}
        onShowSpends={() => setShowSpends(true)}
      />

      {showSpends && (
        <RankCheckSpendsModal onClose={() => setShowSpends(false)} />
      )}

      {showBulkSetup && (
        <RankTrackingBulkSetupModal
          onClose={() => setShowBulkSetup(false)}
          onDone={invalidateConfigs}
        />
      )}

      {showAddKeywords && (
        <RankTrackingAddKeywordsModal
          projectId={projectId}
          onClose={() => setShowAddKeywords(false)}
          onAddDomain={() => {
            setShowAddKeywords(false);
            setShowConfigModal(true);
          }}
          onAdded={(result) => {
            setShowAddKeywords(false);
            invalidateConfigs();
            toast.success(`已添加 ${result.added} 个关键词`);
          }}
        />
      )}

      {showConfigModal && (
        <RankTrackingConfigModal
          projectId={projectId}
          existingConfig={null}
          onClose={() => setShowConfigModal(false)}
          onConfigCreated={invalidateConfigs}
          onSaved={(createdConfigId) => {
            setShowConfigModal(false);
            invalidateConfigs();
            if (createdConfigId) {
              void navigate({
                to: "/p/$projectId/rank-tracking/$configId",
                params: { projectId, configId: createdConfigId },
              });
            }
          }}
        />
      )}
    </>
  );
}
