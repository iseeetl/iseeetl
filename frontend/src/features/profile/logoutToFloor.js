export async function logoutToFloor(vm, close) {
  const result = await vm.$store.dispatch('doLogout');
  if (result === null) return;
  close();
  vm.$store.dispatch('doShowSnackbar', { message: vm.$t('ログアウトしました') });
  if (vm.$route.name !== 'Floor') await vm.$router.push({ name: 'Floor' });
}
