import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import type { OnChangeFn, RowSelectionState } from "@tanstack/react-table";
import { Building2, ListFilterIcon, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  countPersons,
  fetchPersonPage,
  type PatientListItem,
  type PersonListSortOption,
} from "@/features/patients/api/persons-api";
import {
  DEFAULT_PATIENT_LIST_FILTERS,
  getStoredPatientListFilters,
  hasPatientListFilters,
  type PatientListFilters,
  storePatientListFilters,
} from "@/features/patients/model/person-filter-preferences";
import {
  getStoredPersonSortPreference,
  storePersonSortPreference,
} from "@/features/patients/model/person-sort-preferences";
import { PatientList } from "@/features/patients/pages/persons-page-list";
import { PatientSortDropdown } from "@/features/patients/pages/persons-page-sort";
import { PatientFiltersDialog } from "@/features/patients/ui/filter-by-practitioner-dialog";
import { OnboardingDialog } from "@/features/patients/ui/onboarding/onboarding-dialog";
import { PatientBulkActionBar } from "@/features/patients/ui/patient-bulk-action-bar";
import { ReassignPatientsDialog } from "@/features/patients/ui/reassign-patients-dialog";
import { invalidatePersonDetail } from "@/features/patients/utils/person-detail-cache";
import * as m from "@/paraglide/messages";
import { useCurrentUser } from "@/shared/session/use-current-user";
import { useOrg } from "@/shared/session/use-org";
import { Button } from "@/shared/ui/button";
import { EmptyState } from "@/shared/ui/empty-state";
import { InfiniteScrollSentinel } from "@/shared/ui/infinite-scroll-sentinel";
import { ListSearchField } from "@/shared/ui/list-search-field";
import { Loading } from "@/shared/ui/loading";
import { patientsQueryKeys } from "@/shared/utils/query-keys";

const SEARCH_DEBOUNCE_MS = 300;

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timeout);
  }, [value, delayMs]);

  return debounced;
}

function useSearchQuery(search: string) {
  const query = search.trim();
  const debouncedSearch = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  // Count the pending value too, so clearing a search keeps the box until results refresh.
  return { debouncedSearch, hasSearchQuery: query.length > 0 || debouncedSearch.length > 0 };
}

function usePatientsPageData(
  orgId: string | undefined,
  sortOption: PersonListSortOption,
  listFilters: PatientListFilters,
  search: string,
) {
  const { data, isLoading, isFetching, error, hasNextPage, isFetchingNextPage, fetchNextPage } =
    useInfiniteQuery({
      queryKey: [...patientsQueryKeys.personsPrefix(orgId ?? ""), sortOption, listFilters, search],
      queryFn: ({ pageParam }) =>
        fetchPersonPage(orgId ?? "", {
          sort: sortOption,
          filters: listFilters,
          search,
          cursor: pageParam,
        }),
      initialPageParam: null as string | null,
      getNextPageParam: (lastPage) => lastPage.nextCursor,
      enabled: Boolean(orgId),
      placeholderData: (previousData) => previousData,
    });

  const hasActiveListFilters = hasPatientListFilters(listFilters);

  const { data: totalCount } = useQuery({
    queryKey: patientsQueryKeys.personsCount(orgId ?? ""),
    queryFn: () => countPersons(orgId ?? ""),
    enabled: Boolean(orgId) && hasActiveListFilters,
  });

  const patients = useMemo(() => data?.pages.flatMap((page) => page.items) ?? [], [data]);
  const matchCount = data?.pages[0]?.count ?? 0;

  const loadNextPage = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      void fetchNextPage();
    }
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  return {
    patients,
    matchCount,
    hiddenByFiltersCount:
      hasActiveListFilters && totalCount !== undefined ? totalCount - matchCount : 0,
    hasActiveListFilters,
    isLoading,
    isFetching,
    error,
    hasNextPage,
    loadNextPage,
  };
}

/**
 * Row selection, plus "every matching patient" mode: ticking every loaded row offers to
 * select the patients not loaded yet. A new search, filter or organization (`scopeKey`)
 * is a different set of patients, so it clears the selection: otherwise patients no
 * longer on screen would stay selected for bulk actions.
 */
function usePatientSelection(
  patients: PatientListItem[],
  {
    matchCount,
    hasNextPage,
    isFetching,
  }: { matchCount: number; hasNextPage: boolean; isFetching: boolean },
  scopeKey: string,
) {
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [allMatching, setAllMatching] = useState(false);
  const [selectionScope, setSelectionScope] = useState(scopeKey);

  if (selectionScope !== scopeKey) {
    setSelectionScope(scopeKey);
    setRowSelection({});
    setAllMatching(false);
  }

  const allLoaded = useMemo<RowSelectionState>(
    () => Object.fromEntries(patients.map(({ person }) => [person.id, true])),
    [patients],
  );
  const selection = allMatching ? allLoaded : rowSelection;

  const onSelectionChange: OnChangeFn<RowSelectionState> = (updater) => {
    setRowSelection(typeof updater === "function" ? updater(selection) : updater);
    setAllMatching(false);
  };

  const selectedIds = useMemo(
    () => Object.keys(selection).filter((id) => selection[id]),
    [selection],
  );

  const everyLoadedSelected =
    patients.length > 0 && patients.every(({ person }) => rowSelection[person.id]);
  // Wait for loading to finish rather than for the count to reach `matchCount`: that count
  // is from the first page and goes stale when a patient is deleted meanwhile. A new sort
  // briefly reports no next page, but it is still fetching then.
  const isLoadingSelection = allMatching && (hasNextPage || isFetching);

  return {
    selection,
    onSelectionChange,
    selectedIds,
    allMatching,
    selectedCount: isLoadingSelection ? matchCount : selectedIds.length,
    /** Offered once every loaded row is ticked and more patients match. */
    selectAllCount: !allMatching && hasNextPage && everyLoadedSelected ? matchCount : undefined,
    /** Acting on every matching patient waits until they have all loaded. */
    isLoadingSelection,
    selectAllMatching: () => setAllMatching(true),
    clear: () => {
      setRowSelection({});
      setAllMatching(false);
    },
  };
}

/**
 * Patients page displaying a scrollable list of all persons, with subscription
 * data shown where available.
 */
export function PatientsPage() {
  const queryClient = useQueryClient();
  const { selectedOrg, loading: orgsLoading } = useOrg();
  const { user } = useCurrentUser();
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [listFilters, setListFilters] = useState<PatientListFilters>(DEFAULT_PATIENT_LIST_FILTERS);
  const [search, setSearch] = useState("");
  const [sortOption, setSortOption] = useState<PersonListSortOption>(
    () => getStoredPersonSortPreference() ?? "moreRecent",
  );

  const { debouncedSearch, hasSearchQuery } = useSearchQuery(search);
  const {
    patients,
    matchCount,
    hiddenByFiltersCount,
    hasActiveListFilters,
    isLoading,
    isFetching,
    error,
    hasNextPage,
    loadNextPage,
  } = usePatientsPageData(selectedOrg?.id, sortOption, listFilters, debouncedSearch);

  const selection = usePatientSelection(
    patients,
    { matchCount, hasNextPage, isFetching },
    JSON.stringify([selectedOrg?.id, listFilters, debouncedSearch]),
  );
  const selectedPersonIds = selection.selectedIds;

  // Selecting every matching patient needs them all loaded, so keep fetching pages.
  useEffect(() => {
    if (selection.allMatching) {
      loadNextPage();
    }
  }, [selection.allMatching, loadNextPage]);

  const showListControls = patients.length > 0 || hasActiveListFilters || hasSearchQuery;

  const canUseUnassignedFilter = useMemo(() => {
    if (!selectedOrg || !user) {
      return false;
    }

    if (selectedOrg.ownerId === user.id) {
      return true;
    }

    return selectedOrg.organizationUsers.some(
      (organizationUser) =>
        organizationUser.userId === user.id && organizationUser.role === "POWER_USER",
    );
  }, [selectedOrg, user]);

  const handleSortOptionChange = (nextSortOption: PersonListSortOption) => {
    storePersonSortPreference(nextSortOption);
    setSortOption(nextSortOption);
  };

  const handleReassignCompleted = () => {
    const orgId = selectedOrg?.id ?? "";
    void Promise.all([
      queryClient.invalidateQueries({
        queryKey: patientsQueryKeys.personsPrefix(orgId),
      }),
      ...selectedPersonIds.map((personId) => invalidatePersonDetail(queryClient, personId)),
    ]);
  };

  const handleFiltersApply = (nextFilters: PatientListFilters) => {
    if (selectedOrg?.id) {
      storePatientListFilters(selectedOrg.id, nextFilters);
    }

    setListFilters(nextFilters);
  };

  const handleClearFilters = () => {
    handleFiltersApply(DEFAULT_PATIENT_LIST_FILTERS);
  };

  const handleShowFinishedPlans = () => {
    handleFiltersApply({ ...listFilters, hideFinishedPlans: false });
  };

  useEffect(() => {
    if (!selectedOrg?.id) {
      setListFilters(DEFAULT_PATIENT_LIST_FILTERS);
      return;
    }

    setListFilters(getStoredPatientListFilters(selectedOrg.id));
  }, [selectedOrg?.id]);

  if (orgsLoading || (selectedOrg && isLoading)) {
    return <Loading />;
  }

  if (!selectedOrg) {
    return <EmptyState icon={Building2} title={m.no_org()} description={m.no_org_desc()} />;
  }

  if (error) {
    const message = error instanceof Error ? error.message : "Failed to fetch patients";
    return (
      <div className="flex min-h-96 items-center justify-center">
        <div className="text-center">
          <div className="mb-2 font-medium text-destructive">{m.patients_error()}</div>
          <div className="text-sm text-muted-foreground">{message}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 pt-7">
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <div className="flex items-baseline gap-2">
            <h1
              className="text-xl leading-9 font-bold tracking-wide text-foreground uppercase"
              data-testid="patients-heading"
            >
              {m.patients_title()}
            </h1>
            <span className="text-sm text-muted-foreground">({matchCount})</span>
          </div>
          {hiddenByFiltersCount > 0 && !hasSearchQuery ? (
            <p className="text-sm text-muted-foreground">
              {m.patients_filters_hidden_count({ count: hiddenByFiltersCount })}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {showListControls ? (
            <div className="hidden items-center gap-2 xl:flex">
              <div className="w-72">
                <ListSearchField
                  value={search}
                  onChange={setSearch}
                  placeholder={m.patients_search_placeholder()}
                />
              </div>
              <PatientSortDropdown
                sortOption={sortOption}
                onSortOptionChange={handleSortOptionChange}
              />
              <PatientFiltersButton listFilters={listFilters} onClick={() => setFilterOpen(true)} />
            </div>
          ) : null}
          <Button onClick={() => setOnboardingOpen(true)} data-testid="patients-new-button-header">
            <Plus data-icon="inline-start" aria-hidden />
            <span className="sr-only sm:not-sr-only">{m.patient_add()}</span>
          </Button>
        </div>
      </header>

      {showListControls ? (
        <div className="flex items-center gap-2 xl:hidden">
          <div className="min-w-0 flex-1">
            <ListSearchField
              value={search}
              onChange={setSearch}
              placeholder={m.patients_search_placeholder()}
            />
          </div>
          <PatientSortDropdown
            sortOption={sortOption}
            onSortOptionChange={handleSortOptionChange}
          />
          <PatientFiltersButton listFilters={listFilters} onClick={() => setFilterOpen(true)} />
        </div>
      ) : null}

      <PatientList
        items={patients}
        isEmpty={patients.length === 0 && !hasActiveListFilters && !hasSearchQuery}
        filterEmptyState={!hasSearchQuery && hasActiveListFilters ? "filters" : "search"}
        hideFinishedPlans={listFilters.hideFinishedPlans}
        onAdd={() => setOnboardingOpen(true)}
        onClearFilters={handleClearFilters}
        onShowFinishedPlans={handleShowFinishedPlans}
        rowSelection={selection.selection}
        onRowSelectionChange={selection.onSelectionChange}
      />
      <InfiniteScrollSentinel hasMore={hasNextPage} onLoadMore={loadNextPage} />

      <PatientBulkActionBar
        selectedCount={selection.selectedCount}
        selectAllCount={selection.selectAllCount}
        onSelectAll={selection.selectAllMatching}
        reassignDisabled={selection.isLoadingSelection}
        onReassign={() => setReassignOpen(true)}
        onClear={selection.clear}
      />

      <ReassignPatientsDialog
        open={reassignOpen}
        onOpenChange={setReassignOpen}
        organizationId={selectedOrg.id}
        selectedPersonIds={selectedPersonIds}
        onCompleted={handleReassignCompleted}
      />

      <PatientFiltersDialog
        open={filterOpen}
        onOpenChange={setFilterOpen}
        organizationId={selectedOrg.id}
        selectedFilters={listFilters}
        showUnassignedOption={canUseUnassignedFilter}
        onApply={handleFiltersApply}
      />

      <OnboardingDialog open={onboardingOpen} onOpenChange={setOnboardingOpen} />
    </div>
  );
}

function formatFilterSummary(filters: PatientListFilters): string {
  const parts: string[] = [];

  if (filters.assignment?.kind === "practitioner") {
    parts.push(filters.assignment.name);
  } else if (filters.assignment?.kind === "unassigned") {
    parts.push(m.patients_filter_unassigned());
  }

  if (filters.hideFinishedPlans) {
    parts.push(m.patients_filters_hide_finished());
  }

  return parts.join(", ");
}

function PatientFiltersButton({
  listFilters,
  onClick,
}: Readonly<{
  listFilters: PatientListFilters;
  onClick: () => void;
}>) {
  const hasActiveFilters = hasPatientListFilters(listFilters);
  const filterSummary = formatFilterSummary(listFilters);

  return (
    <Button
      variant={hasActiveFilters ? "secondary" : "outline"}
      size="sm"
      type="button"
      onClick={onClick}
      aria-label={
        hasActiveFilters
          ? m.patients_filters_active_aria({ summary: filterSummary })
          : m.patients_filters()
      }
      data-testid="patient-filters-button"
    >
      <ListFilterIcon data-icon="inline-start" aria-hidden />
      <span className="hidden sm:inline">{m.patients_filters()}</span>
    </Button>
  );
}
