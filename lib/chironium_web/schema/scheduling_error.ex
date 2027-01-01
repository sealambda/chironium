defimpl AshGraphql.Error, for: AshBookings.Error do
  def to_error(error) do
    message = Exception.message(error)

    %{
      message: message,
      short_message: message,
      code: Atom.to_string(error.code),
      vars: %{starts_at: error.starts_at && DateTime.to_iso8601(error.starts_at)},
      fields: if(error.starts_at, do: [:starts_at], else: [])
    }
  end
end

defimpl AshGraphql.Error, for: Chironium.Scheduling.PublicBooking.RateLimited do
  def to_error(error) do
    message = Exception.message(error)
    %{message: message, short_message: message, code: "rate_limited", vars: %{}, fields: []}
  end
end

defimpl AshGraphql.Error, for: Chironium.Scheduling.SeriesWithColleague do
  def to_error(error) do
    message = Exception.message(error)

    %{
      message: message,
      short_message: message,
      code: "series_with_colleague",
      vars: %{},
      fields: []
    }
  end
end
