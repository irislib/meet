import { mount } from 'svelte'
import { installChunkRecovery } from '@iris/svelte-ui/chunkRecovery'
import 'virtual:uno.css'
import './app.css'
import App from './App.svelte'

installChunkRecovery({
  canReload: () =>
    !Array.from(document.querySelectorAll<HTMLMediaElement>('video, audio')).some(
      (media) => media.srcObject !== null,
    ),
})

const app = mount(App, {
  target: document.getElementById('app')!,
})

export default app
