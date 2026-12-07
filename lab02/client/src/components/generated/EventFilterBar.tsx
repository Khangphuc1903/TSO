import { EVENT_CATEGORIES } from '../../types/event';

export type BoardViewMode = 'grid' | 'list';

interface EventFilterBarProps {
  searchQuery: string;
  categoryFilter: string;
  viewMode: BoardViewMode;
  onSearchChange: (value: string) => void;
  onCategoryChange: (value: string) => void;
  onViewModeChange: (mode: BoardViewMode) => void;
  onClearFilters: () => void;
}

export function EventFilterBar({
  searchQuery,
  categoryFilter,
  viewMode,
  onSearchChange,
  onCategoryChange,
  onViewModeChange,
  onClearFilters,
}: EventFilterBarProps) {
  const hasActiveFilters = searchQuery.trim().length > 0 || categoryFilter !== '';

  return (
    <div className="filter-bar card" role="search" aria-label="Filter campus events">
      <div className="filter-inputs">
        <label className="filter-field" htmlFor="event-search-input">
          <span>Search</span>
          <input
            id="event-search-input"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search title or location..."
          />
        </label>

        <label className="filter-field" htmlFor="event-category-select">
          <span>Category</span>
          <select
            id="event-category-select"
            value={categoryFilter}
            onChange={(e) => onCategoryChange(e.target.value)}
          >
            <option value="">All categories</option>
            {EVENT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="filter-toolbar">
        <div className="category-pills" role="group" aria-label="Quick category filter">
          <button
            type="button"
            className={`pill-btn ${categoryFilter === '' ? 'is-active' : ''}`}
            aria-pressed={categoryFilter === ''}
            onClick={() => onCategoryChange('')}
          >
            All
          </button>
          {EVENT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`pill-btn ${categoryFilter === cat ? 'is-active' : ''}`}
              aria-pressed={categoryFilter === cat}
              onClick={() => onCategoryChange(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="filter-view-controls">
          {hasActiveFilters && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onClearFilters}
            >
              Clear filters
            </button>
          )}
          <div className="view-toggle" role="group" aria-label="Layout view">
            <button
              type="button"
              className={`pill-btn ${viewMode === 'grid' ? 'is-active' : ''}`}
              aria-pressed={viewMode === 'grid'}
              onClick={() => onViewModeChange('grid')}
            >
              Cards
            </button>
            <button
              type="button"
              className={`pill-btn ${viewMode === 'list' ? 'is-active' : ''}`}
              aria-pressed={viewMode === 'list'}
              onClick={() => onViewModeChange('list')}
            >
              List
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
