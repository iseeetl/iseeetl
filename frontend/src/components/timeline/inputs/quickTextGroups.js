function localized(value, field, lang) {
  if (!value) return '';
  const translation = value.lang !== lang && Array.isArray(value.translations)
    ? value.translations.find(t => t.lang === lang) : null;
  return translation?.content || value[field] || '';
}

const byOrder = (a, b) => (a.order || 0) - (b.order || 0);

export const quickTextGroupsMixin = {
  computed: {
    pickerGroups() {
      const groups = Array.isArray(this.roomQuickTextGroups) ? this.roomQuickTextGroups : [];
      return groups.filter(group => !group.is_emoji).sort(byOrder).map(group => {
        const items = this.roomQuickTextItemsByGroup?.[group._id];
        return {
          id: group._id,
          title: localized(group, 'title', this.lang),
          items: (Array.isArray(items) ? [...items] : []).sort(byOrder)
            .map(raw => ({ raw, label: this.itemLabel(raw) })).filter(item => item.label.trim()),
        };
      }).filter(group => group.items.length);
    },
  },
  methods: {
    itemLabel(item) { return localized(item, 'label', this.lang); },
  },
};
