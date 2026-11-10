import axios from 'axios'
import { apiErrorMessage } from './apiError.js'

const api = axios.create({
  baseURL: '/api',
  timeout: 60_000,
  responseType: 'json',
  transitional: { silentJSONParsing: false },
  validateStatus: () => true,
})

export async function request(
  path,
  { method = 'GET', body, account, signal, timeout = 60_000 } = {}
) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (account) headers.Authorization = 'Bearer ' + (await account.getIdToken())
  let response
  try {
    response = await api.request({ url: path, method, headers, data: body, signal, timeout })
  } catch (error) {
    if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
      throw new Error('The request took too long. Refresh to check whether it finished.', {
        cause: error,
      })
    }
    if (error.code === 'ERR_BAD_RESPONSE')
      throw new Error(apiErrorMessage(error.response?.data, error.response?.headers), { cause: error })
    throw new Error('Could not connect to the Codence server.', { cause: error })
  }
  if (response.status === 204) return null
  const data = response.data
  if (response.status < 200 || response.status >= 300 || !data) {
    throw Object.assign(new Error(apiErrorMessage(data, response.headers)), {
      status: response.status,
      data,
    })
  }
  return data
}

export const getApiHealth = () => request('/health')
