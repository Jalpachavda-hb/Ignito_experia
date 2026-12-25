import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from '@tanstack/react-router'
import {
  Atom, BarChart3, Building2, ChevronRight, CreditCard,
  FlaskConical, FolderTree, LayoutDashboard, LogOut, Receipt,
  TrendingUp, User, ChevronsUpDown
} from 'lucide-react'
import { useAuthStore } from '@/stores/auth-store'
import { useCategoriesQuery } from '@/features/lab-categories/data/api'
import { toast } from 'sonner'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar
} from '@/components/ui/sidebar'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const NAV_ITEMS = [
  {
    group: 'Main',
    items: [
      { icon: LayoutDashboard, label: 'Dashboard', to: '/' },
      { icon: Building2, label: 'Universities', to: '/universities' },
      { icon: User, label: 'User Management', to: '/users' },
      { icon: FlaskConical, label: 'Lab Management', to: '/labs' },
      { icon: Atom, label: 'Physics Lab 3D', to: '/physics' },
      { icon: FolderTree, label: 'Lab Categories', to: '/lab-categories' },
      { icon: Atom, label: 'Chemistry Lab', to: '/chemistry' },
      { icon: Atom, label: '3D Science Lab', to: '/science-lab' },
      { icon: CreditCard, label: 'Token Management', to: '/credits' },
      { icon: Receipt, label: 'Transactions', to: '/transactions' },
      { icon: TrendingUp, label: 'Revenue & Analytics', to: '/revenue' },
      { icon: BarChart3, label: 'Reports', to: '/reports' },
    ],
  },
  {
    group: 'Account',
    items: [
      { icon: User, label: 'Profile', to: '/profile' },
    ],
  },
]

export function OwnerSidebar() {
  const { isMobile } = useSidebar()
  const location = useLocation()
  const currentPath = location.pathname
  const currentSearch = (location.search || {}) as { categoryId?: string | number }
  const activeCategoryParam = currentSearch.categoryId != null ? String(currentSearch.categoryId) : ''
  const { user, logout } = useAuthStore()
  const navigate = useNavigate()
  const { data: categoriesResponse } = useCategoriesQuery('all')
  const categories = categoriesResponse?.categories || []
  const uncategorizedCount = categoriesResponse?.uncategorizedCount || 0
  const isOnLabs = currentPath.startsWith('/labs')
  const [labsOpen, setLabsOpen] = useState(isOnLabs)

  useEffect(() => {
    if (isOnLabs) setLabsOpen(true)
  }, [isOnLabs])

  const handleLogout = () => {
    logout()
    toast.success('Logged out successfully')
    navigate({ to: '/sign-in' })
  }

  const isActive = (to: string) => {
    if (to === '/') return currentPath === '/'
    return currentPath.startsWith(to)
  }

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <div className="flex items-center justify-center gap-2 px-2 py-4">
          <img src="/images/logo.png" alt="Ignito Experia" className="h-16 w-auto object-contain transition-all group-data-[collapsible=icon]:hidden" />
          <img src="/images/favicon.png" alt="Ignito Experia" className="h-8 w-8 object-contain hidden group-data-[collapsible=icon]:block" />
        </div>
      </SidebarHeader>

      <SidebarContent>
        {NAV_ITEMS.map((group) => (
          <SidebarGroup key={group.group}>
            <SidebarGroupLabel className="group-data-[collapsible=icon]:hidden">{group.group}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map((item) => {
                const Icon = item.icon
                const active = isActive(item.to)

                if (item.to === '/labs') {
                  return (
                    <Collapsible
                      key={item.to}
                      asChild
                      open={labsOpen}
                      onOpenChange={setLabsOpen}
                      className="group/collapsible"
                    >
                      <SidebarMenuItem>
                        <CollapsibleTrigger asChild>
                          <SidebarMenuButton
                            isActive={isOnLabs}
                            tooltip={item.label}
                          >
                            <Icon className="h-4 w-4 shrink-0" />
                            <span>{item.label}</span>
                            <ChevronRight className="ms-auto h-4 w-4 shrink-0 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90 group-data-[collapsible=icon]:hidden" />
                          </SidebarMenuButton>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <SidebarMenuSub>
                            <SidebarMenuSubItem>
                              <SidebarMenuSubButton
                                asChild
                                isActive={isOnLabs && !activeCategoryParam}
                              >
                                <Link to="/labs">
                                  <span>All Labs</span>
                                </Link>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                            {categories.map((cat) => {
                              const catIdStr = String(cat.categoryId)
                              const isCatActive = isOnLabs && activeCategoryParam === catIdStr
                              return (
                                <SidebarMenuSubItem key={cat.categoryId}>
                                  <SidebarMenuSubButton asChild isActive={isCatActive}>
                                    <Link
                                      to="/labs"
                                      search={{ categoryId: catIdStr }}
                                      className="flex items-center justify-between gap-2"
                                    >
                                      <span className="truncate">{cat.categoryName}</span>
                                      <span className="ms-auto rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                                        {cat.labCount ?? 0}
                                      </span>
                                    </Link>
                                  </SidebarMenuSubButton>
                                </SidebarMenuSubItem>
                              )
                            })}
                            {uncategorizedCount > 0 && (
                              <SidebarMenuSubItem>
                                <SidebarMenuSubButton
                                  asChild
                                  isActive={isOnLabs && activeCategoryParam === 'uncategorized'}
                                >
                                  <Link
                                    to="/labs"
                                    search={{ categoryId: 'uncategorized' }}
                                    className="flex items-center justify-between gap-2"
                                  >
                                    <span className="truncate">Uncategorized</span>
                                    <span className="ms-auto rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                                      {uncategorizedCount}
                                    </span>
                                  </Link>
                                </SidebarMenuSubButton>
                              </SidebarMenuSubItem>
                            )}
                          </SidebarMenuSub>
                        </CollapsibleContent>
                      </SidebarMenuItem>
                    </Collapsible>
                  )
                }

                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      tooltip={item.label}
                    >
                      <Link to={item.to}>
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                >
                  <Avatar className="h-8 w-8 rounded-lg">
                    <AvatarFallback className="rounded-lg bg-primary/10 text-primary font-bold">
                      {user?.fullName ? user.fullName.substring(0, 2).toUpperCase() : 'OW'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-start text-sm leading-tight group-data-[collapsible=icon]:hidden">
                    <span className="truncate font-semibold">{user?.fullName || 'Owner User'}</span>
                    <span className="truncate text-xs text-muted-foreground">{user?.email || 'owner@ignito.com'}</span>
                  </div>
                  <ChevronsUpDown className="ms-auto size-4 group-data-[collapsible=icon]:hidden" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                className="w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg"
                side={isMobile ? 'bottom' : 'right'}
                align="end"
                sideOffset={4}
              >
                <DropdownMenuLabel className="p-0 font-normal">
                  <div className="flex items-center gap-2 px-1 py-1.5 text-start text-sm">
                    <Avatar className="h-8 w-8 rounded-lg">
                      <AvatarFallback className="rounded-lg bg-primary/10 text-primary font-bold">
                        {user?.fullName ? user.fullName.substring(0, 2).toUpperCase() : 'OW'}
                      </AvatarFallback>
                    </Avatar>
                    <div className="grid flex-1 text-start text-sm leading-tight">
                      <span className="truncate font-semibold">{user?.fullName || 'Owner User'}</span>
                      <span className="truncate text-xs text-muted-foreground">{user?.email || 'owner@ignito.com'}</span>
                    </div>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:bg-destructive/10 focus:text-destructive cursor-pointer"
                  onClick={handleLogout}
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
