import { createApp } from 'vue'
import App from './App.vue'
import './style.css'
import './render/fonts'
import { installPwa } from './pwa'

createApp(App).mount('#app')
installPwa()
