export function linkedTaskFiles(project, taskId) {
  const paths = new Set(
    (project.taskFileLinks || []).filter(link => link.taskId === taskId).map(link => link.path)
  )
  return project.files.filter(file => paths.has(file.path) || file.versions[0]?.taskId === taskId)
}
